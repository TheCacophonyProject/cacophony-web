/*
cacophony-api: The Cacophony Project API server
Copyright (C) 2018  The Cacophony Project

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published
by the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program.  If not, see <http://www.gnu.org/licenses/>.
*/

import { validateFields } from "../middleware.js";
import { successResponse } from "./responseUtil.js";
import { body, param, query } from "express-validator";
import type { Application, NextFunction, Request, Response } from "express";
import {
  extractJwtAuthorizedUser,
  extractJWTInfo,
  extractValFromRequest,
  fetchAdminAuthorizedRequiredGroupByNameOrId,
  fetchAuthorizedRequiredDevicesInGroup,
  fetchAuthorizedRequiredGroupByNameOrId,
  fetchAuthorizedRequiredGroups,
  fetchAuthorizedRequiredSchedulesForGroup,
  fetchAuthorizedRequiredStationByNameInGroup,
  fetchAuthorizedRequiredStationsForGroup,
  fetchUnauthorizedOptionalGroupByNameOrId,
  fetchUnauthorizedOptionalUserByEmailOrId,
  fetchUnauthorizedRequiredGroupByNameOrId,
  fetchUnauthorizedRequiredInvitationById,
  fetchUnauthorizedRequiredUserByEmailOrId,
  fetchUnauthorizedRequiredUserById,
  parseJSONField,
  RequestContext,
} from "../extract-middleware.js";
import { jsonSchemaOf } from "../schema-validation.js";
import ApiCreateStationDataSchema from "@schemas/api/station/ApiCreateStationData.schema.json" with { type: "json" };
import ApiGroupSettingsSchema from "@schemas/api/group/ApiGroupSettings.schema.json" with { type: "json" };
import ApiGroupUserSettingsSchema from "@schemas/api/group/ApiGroupUserSettings.schema.json" with { type: "json" };
import {
  atMostOneOf,
  booleanOf,
  deprecatedField,
  emailOf,
  exactlyOneOf,
  idOf,
  nameOf,
  nameOrIdOf,
  validNameOf,
} from "../validation-middleware.js";
import {
  AuthorizationError,
  ClientError,
  UnprocessableError,
} from "../customErrors.js";
import { mapDevicesResponse } from "./Device.js";
import type {
  ApiGroupResponse,
  ApiGroupSettings,
  ApiGroupUserResponse,
  ApiGroupUserSettings,
} from "@typedefs/api/group.js";
import type {
  ApiDeviceAction,
  ApiDeviceResponse,
} from "@typedefs/api/device.js";
import type {
  ApiCreateStationData,
  ApiStationResponse,
} from "@typedefs/api/station.js";
import type { ApiScheduleResponse } from "@typedefs/api/schedule.js";
import { mapSchedule } from "@api/V1/Schedule.js";
import { mapStation, mapStations } from "./Station.js";
import { DeviceCommsMode, HttpStatusCode } from "@typedefs/api/consts.js";
import { urlNormaliseName } from "@/emails/htmlEmailUtils.js";
import {
  HasManyAddAssociationMixinOptions,
  Op,
  Sequelize,
  WhereOptions,
} from "sequelize";
import {
  sendAddedToGroupNotificationEmail,
  sendGroupInviteExistingMemberEmail,
  sendGroupInviteNewMemberEmail,
  sendLeftGroupNotificationEmail,
  sendRemovedFromGroupNotificationEmail,
  sendRemovedFromInvitedGroupNotificationEmail,
  sendUpdatedGroupPermissionsNotificationEmail,
} from "@/emails/transactionalEmails.js";
import {
  getInviteToGroupToken,
  getInviteToGroupTokenExistingUser,
} from "@api/auth.js";
import type {
  GroupId,
  GroupInvitationId,
  UserId,
} from "@typedefs/api/common.js";
import config from "@config";
import {
  latLngApproxDistance,
  MIN_STATION_SEPARATION_METERS,
} from "@models/util/locationUtils.js";
import { Group } from "@models/Group.js";
import { GroupInvites } from "@models/GroupInvites.js";
import { GroupUsers } from "@models/GroupUsers.js";
import { User } from "@models/User.js";
import { Station } from "@models/Station.js";
import { DeviceHistory } from "@models/DeviceHistory.js";
import { Device } from "@models/Device.js";
import { DeviceAction } from "@models/DeviceAction.js";
const mapGroup = (
  group: Group,
  viewAsSuperAdmin: boolean,
): ApiGroupResponse => {
  const groupData: ApiGroupResponse = {
    id: group.id,
    groupName: group.groupName,
    admin: viewAsSuperAdmin || group.Users[0].GroupUsers.admin,
    owner: viewAsSuperAdmin || group.Users[0].GroupUsers.owner,
  };
  if (group.settings) {
    groupData.settings = group.settings;
  }
  if (group.Users && group.Users.length && group.Users[0].GroupUsers.settings) {
    groupData.userSettings = group.Users[0].GroupUsers.settings;
  }
  if (group.lastThermalRecordingTime) {
    groupData.lastThermalRecordingTime =
      group.lastThermalRecordingTime.toISOString();
  }
  if (group.lastAudioRecordingTime) {
    groupData.lastAudioRecordingTime =
      group.lastAudioRecordingTime.toISOString();
  }
  if (group.earliestThermalRecordingTime) {
    groupData.earliestThermalRecordingTime =
      group.earliestThermalRecordingTime.toISOString();
  }
  if (group.earliestAudioRecordingTime) {
    groupData.earliestAudioRecordingTime =
      group.earliestAudioRecordingTime.toISOString();
  }
  const pending = !viewAsSuperAdmin && group.Users[0].GroupUsers.pending;
  if (pending) {
    groupData.pending = pending;
    // If the user is only pending, they shouldn't see these fields.
    delete groupData.lastAudioRecordingTime;
    delete groupData.lastThermalRecordingTime;
    delete groupData.earliestAudioRecordingTime;
    delete groupData.earliestThermalRecordingTime;
    delete groupData.userSettings;
    delete groupData.settings;
  }
  return groupData;
};

export const mapLegacyGroupsResponse = (groups: ApiGroupResponse[]) =>
  groups.map(({ groupName, ...rest }) => ({
    groupname: groupName,
    groupName,
    ...rest,
  }));

const mapGroups = (
  groups: Group[],
  viewAsSuperAdmin: boolean,
): ApiGroupResponse[] =>
  groups.map((group) => mapGroup(group, viewAsSuperAdmin));

export interface ApiGroupsResponseSuccess {
  groups: ApiGroupResponse[];
}

export interface ApiGroupResponseSuccess {
  group: ApiGroupResponse;
}

export interface ApiGroupUsersResponseSuccess {
  users: ApiGroupUserResponse[];
}

export interface ApiGroupDevicesResponseSuccess {
  devices: ApiDeviceResponse[];
}

export interface ApiCreateStationDataBody {
  stations: ApiCreateStationData[];
}

export interface ApiCreateSingleStationDataBody {
  station: ApiCreateStationData;
}

export interface ApiStationResponseSuccess {
  stations: ApiStationResponse[];
}

export interface ApiScheduleConfigs {
  schedules: ApiScheduleResponse[];
}

export interface ApiGroupSettingsBody {
  settings: ApiGroupSettings;
}

export interface ApiGroupUserSettingsBody {
  settings: ApiGroupUserSettings;
}

// NOTE: In theory someone could choose one of these as their group name,
//  and break a bunch of url resolving on browse - so let's make them reserved.
const RESERVED_GROUP_NAMES = [
  "my-settings",
  "sign-in",
  "sign-out",
  "register",
  "end-user-agreement",
  "forgot-password",
  "reset-password",
  "confirm-project-membership-request",
  "accept-invite",
  "confirm-account-email",
  "setup",
];

// Users who haven't explicitly saved any settings are notified of trap actions by default.
const receivesTrapActionEmails = (member: GroupUsers): boolean =>
  !member.settings ||
  member.settings.notificationPreferences?.trapActions === true;

// A project must always have at least one admin, so check whether the given user is the only one.
const isSoleProjectAdmin = async (
  groupId: GroupId,
  userId: UserId,
): Promise<boolean> => {
  const admins = await GroupUsers.findAll({
    where: {
      GroupId: groupId,
      admin: true,
      removedAt: { [Op.eq]: null },
      pending: { [Op.eq]: null },
    },
    attributes: ["UserId"],
  });
  return admins.length === 1 && admins[0].UserId === userId;
};

const getConfirmedProjectMembers = async (
  groupId: GroupId,
): Promise<GroupUsers[]> =>
  GroupUsers.findAll({
    where: {
      GroupId: groupId,
      removedAt: { [Op.eq]: null },
      pending: { [Op.eq]: null },
    },
    include: [{ model: User, attributes: [], where: { emailConfirmed: true } }],
  });

export default function (app: Application, baseUrl: string) {
  const apiUrl = `${baseUrl}/groups`;

  /**
   * @api {post} /api/v1/groups Create a new group
   * @apiName NewGroup
   * @apiGroup Group
   *
   * @apiDescription Creates a new group, with the requesting user as its admin and owner.  Group names must be
   * unique, ignoring differences in case and spaces versus hyphens, and some names are reserved.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiBody {String} groupName Unique group name.
   *
   * @apiUse V1ResponseSuccess
   * @apiSuccess {Integer} groupId Id of the newly created group.
   * @apiUse V1ResponseError
   */
  app.post(
    apiUrl,
    extractJwtAuthorizedUser,
    validateFields([
      exactlyOneOf(
        validNameOf(body("groupname")),
        validNameOf(body("groupName")),
      ),
    ]),
    fetchUnauthorizedOptionalGroupByNameOrId(body(["groupname", "groupName"])),
    async (request: Request, response: Response, next: NextFunction) => {
      if (!response.locals.group) {
        const groupName = extractValFromRequest(
          request,
          body(["groupname", "groupName"]),
        );

        const urlNormalisedGroupName = urlNormaliseName(groupName);
        if (RESERVED_GROUP_NAMES.includes(urlNormalisedGroupName)) {
          return next(
            new ClientError(
              "Group name is reserved",
              HttpStatusCode.Unprocessable,
            ),
          );
        }
        // Check for urlNormalised versions of group name against url normalised versions of *all* other group names.
        const allGroups = await Group.findAll({
          attributes: ["groupName"],
        });
        const urlNormalisedExistingGroups = allGroups.map((group) =>
          urlNormaliseName(group.groupName),
        );
        if (urlNormalisedExistingGroups.includes(urlNormalisedGroupName)) {
          return next(
            new ClientError("Group name in use", HttpStatusCode.Unprocessable),
          );
        }
      } else {
        return next(
          new ClientError("Group name in use", HttpStatusCode.Unprocessable),
        );
      }
      return next();
    },
    async (request: Request, response: Response) => {
      const groupName = (
        request.body.groupname || request.body.groupName
      ).trim();
      const newGroup = await Group.create({ groupName });
      if (!config.productionEnv) {
        for (const secretName of config.groupNamesWithRedactedThermalRecordings ||
          []) {
          if (groupName.includes(secretName)) {
            // NOTE: in CI testing, this group name is used to add a group to the
            // secret thermal-redacted list.
            config.groupIdsWithRedactedThermalRecordings.push(newGroup.id);
          }
        }
      }
      await newGroup.addUser(response.locals.requestUser.id, {
        // Creating user is set as the group owner by default.
        through: { admin: true, owner: true },
      } as HasManyAddAssociationMixinOptions);
      return successResponse(response, "Created new group.", {
        groupId: newGroup.id,
      });
    },
  );

  /**
   * @api {get} /api/v1/groups Get all groups the user has access to
   * @apiName GetGroups
   * @apiGroup Group
   * @apiDescription Returns the groups the user is a member of, plus any groups they have a pending invitation
   * to join (marked with `pending: "invited"`).  Pending groups only include the id, name and permissions the
   * user would have.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiUse V1ResponseSuccess
   * @apiInterface {apiSuccess::ApiGroupsResponseSuccess}
   * @apiSuccessExample {JSON} ApiGroup[]:
   * [{
   *   "id": 1,
   *   "groupName": "My group",
   *   "admin": false,
   *   "owner": false,
   *   "lastThermalRecordingTime": "2021-11-09T02:22:57.777Z",
   *   "lastAudioRecordingTime": "2021-11-09T02:22:57.777Z",
   *   "earliestThermalRecordingTime": "2021-01-01T00:00:00.000Z",
   *   "earliestAudioRecordingTime": "2021-01-01T00:00:00.000Z"
   * }]
   * @apiUse V1ResponseError
   */
  app.get(
    apiUrl,
    extractJwtAuthorizedUser,
    validateFields([
      query("view-mode").optional().equals("user"),
      deprecatedField(query("where")), // Sidekick
    ]),
    fetchAuthorizedRequiredGroups,
    async (request: Request, response: Response, next: NextFunction) => {
      let groups: ApiGroupResponse[] = mapGroups(
        response.locals.groups,
        response.locals.viewAsSuperUser,
      );
      if (request.headers["user-agent"].includes("okhttp")) {
        // Sidekick UA
        groups = mapLegacyGroupsResponse(groups);
      } else {
        const oneYearAgo = new Date(
          new Date().setDate(new Date().getDate() - 365),
        );
        const actualUser = await User.findByPk(response.locals.requestUser.id);
        if (!actualUser) {
          return next(new AuthorizationError("User not found"));
        }
        if (actualUser.createdAt > oneYearAgo) {
          // Check invites that haven't expired
          const invites = await GroupInvites.findAll({
            where: { email: actualUser.email },
            include: {
              model: Group,
              attributes: ["groupName"],
            },
          });
          if (invites.length) {
            const invitesMapped = invites.map(
              (invite) =>
                ({
                  groupName: invite.Group.groupName,
                  admin: invite.admin,
                  owner: invite.owner,
                  id: invite.GroupId,
                  pending: "invited",
                }) as ApiGroupResponse,
            );
            groups = [...groups, ...invitesMapped];
          }
        }
      }
      return successResponse(response, { groups });
    },
  );

  /**
   * @api {get} /api/v1/groups/:groupIdOrName Get a group by name or id
   * @apiName GetGroup
   * @apiGroup Group
   * @apiDescription A group member or an admin member with globalRead permissions can view details of a group.
   *
   * @apiParam {Integer|String} groupIdOrName group id or group name
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiUse V1ResponseSuccess
   * @apiInterface {apiSuccess::ApiGroupResponseSuccess}
   * @apiSuccessExample {JSON} ApiGroup:
   * {
   *   "id": 1,
   *   "groupName": "My group",
   *   "admin": false,
   *   "owner": false,
   *   "lastThermalRecordingTime": "2021-11-09T02:22:57.777Z",
   *   "lastAudioRecordingTime": "2021-11-09T02:22:57.777Z",
   *   "earliestThermalRecordingTime": "2021-01-01T00:00:00.000Z",
   *   "earliestAudioRecordingTime": "2021-01-01T00:00:00.000Z"
   * }
   * @apiUse V1ResponseError
   */
  app.get(
    `${apiUrl}/:groupIdOrName`,
    extractJwtAuthorizedUser,
    validateFields([
      nameOrIdOf(param("groupIdOrName")),
      query("view-mode").optional().equals("user"),
    ]),
    fetchAuthorizedRequiredGroupByNameOrId(param("groupIdOrName")),
    async (_request: Request, response: Response) => {
      return successResponse(response, {
        group: mapGroup(response.locals.group, response.locals.viewAsSuperUser),
      });
    },
  );

  /**
   * @api {get} /api/v1/groups/:groupIdOrName/devices Retrieves all devices for a group (only active devices by default).
   * @apiName GetDevicesForGroup
   * @apiGroup Group
   * @apiDescription A group member or an admin member with globalRead permissions can view devices that belong
   * to a group.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiParam {String|Integer} groupIdOrName group id or group name
   * @apiQuery {Boolean} [only-active=true] Only return active devices.  Set to `false` to include inactive devices.
   *
   * @apiUse V1ResponseSuccess
   * @apiInterface {apiSuccess::ApiGroupDevicesResponseSuccess} devices List of devices associated with the group
   * @apiUse DevicesList
   * @apiUse V1ResponseError
   */
  app.get(
    `${apiUrl}/:groupIdOrName/devices`,
    extractJwtAuthorizedUser,
    validateFields([
      query("view-mode").optional().equals("user"),
      nameOrIdOf(param("groupIdOrName")),
      atMostOneOf(
        deprecatedField(query("onlyActive").optional().isBoolean().toBoolean()),
        query("only-active").optional().isBoolean().toBoolean(),
      ),
    ]),
    fetchAuthorizedRequiredGroupByNameOrId(param("groupIdOrName")),
    fetchAuthorizedRequiredDevicesInGroup(param("groupIdOrName")),
    async (_request: Request, response: Response) => {
      return successResponse(response, "Got devices for group", {
        devices: mapDevicesResponse(
          response.locals.devices,
          response.locals.viewAsSuperUser,
        ),
      });
    },
  );

  /**
   * @api {get} /api/v1/groups/:groupIdOrName/users Retrieves all users for a group.
   * @apiName GetUsersForGroup
   * @apiGroup Group
   * @apiDescription A group member or an admin member with globalRead permissions can view users that belong
   * to a group.  Users who have been invited by email but have not yet created an account are included with
   * their email address as the `userName`, and a `pending` status of `"invited"`.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiParam {Integer|String} groupIdOrName group id or group name
   *
   * @apiUse V1ResponseSuccess
   * @apiInterface {apiSuccess::ApiGroupUsersResponseSuccess} users List of users associated with the group
   * @apiUse V1ResponseError
   */
  app.get(
    `${apiUrl}/:groupIdOrName/users`,
    extractJwtAuthorizedUser,
    validateFields([
      nameOrIdOf(param("groupIdOrName")),
      query("view-mode").optional().equals("user"),
    ]),
    fetchAuthorizedRequiredGroupByNameOrId(param("groupIdOrName")),
    async (_request: Request, response: Response) => {
      const users: User[] = await response.locals.group.getUsers({
        attributes: ["id", "userName"],
        through: { where: { removedAt: { [Op.eq]: null } } },
      });
      const existingUsers: ApiGroupUserResponse[] = users.map(
        ({ userName, id, GroupUsers }) => {
          const user: ApiGroupUserResponse = {
            userName,
            id,
            admin: GroupUsers.admin,
            owner: GroupUsers.owner,
          };
          if (GroupUsers.pending) {
            user.pending = GroupUsers.pending;
          }
          return user;
        },
      );
      const invitedUsers = await GroupInvites.findAll({
        where: {
          GroupId: response.locals.group.id,
        },
      });
      const futureUsers: ApiGroupUserResponse[] = invitedUsers.map(
        ({ email, admin, owner }) => ({
          userName: email,
          admin,
          owner,
          pending: "invited",
        }),
      );
      return successResponse(response, "Got users for group", {
        users: [...existingUsers, ...futureUsers],
      });
    },
  );

  /**
   * @api {get} /api/v1/groups/:groupIdOrName/schedules Get audio bait schedules for a group
   * @apiName GetSchedulesForGroup
   * @apiGroup Schedules
   * @apiDescription This call is used to retrieve the any audio bait schedules for a group.
   * @apiUse V1UserAuthorizationHeader
   * @apiParam {Integer} groupIdOrName Id of group to get schedules for
   *
   * @apiInterface {apiSuccess::ApiScheduleConfigs} schedules Metadata of the schedules.
   * @apiUse V1ResponseSuccess
   *
   * @apiUse V1ResponseError
   */
  app.get(
    `${apiUrl}/:groupIdOrName/schedules`,
    extractJwtAuthorizedUser,
    validateFields([idOf(param("groupIdOrName"))]),
    fetchAuthorizedRequiredSchedulesForGroup(param("groupIdOrName")),
    async (_request: Request, response: Response) => {
      return successResponse(response, "Got schedules for group", {
        schedules: response.locals.schedules.map(mapSchedule),
      });
    },
  );

  /**
   * @api {post} /api/v1/groups/users Add a user to a group.
   * @apiName AddUserToGroup
   * @apiGroup Group
   * @apiDescription This call can add a user to a group. It must be authenticated
   * by an admin from the group or a user with global write permission. It can also be used to update the
   * admin and owner status of an existing group member, or of a user with a pending email invitation.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiBody {String} [group] name of the group (either this or 'groupId' must be specified).
   * @apiBody {Integer} [groupId] id of the group (either this or 'group' must be specified).
   * @apiBody {String} [email] Email address of the user to add to the group (either this or 'userId' must be specified).
   * @apiBody {Integer} [userId] id of the user to add to the group (either this or 'email' must be specified).
   * @apiBody {Boolean} [admin=false] If the user should be an admin for the group.
   * @apiBody {Boolean} [owner=false] If the user should be marked as a group owner.
   *
   * @apiUse V1ResponseSuccess
   * @apiUse V1ResponseError
   */
  app.post(
    `${apiUrl}/users`,
    extractJwtAuthorizedUser,
    validateFields([
      exactlyOneOf(nameOf(body("group")), idOf(body("groupId"))),
      exactlyOneOf(emailOf(body("email")), idOf(body("userId"))),
      booleanOf(body("admin")).optional().default(false),
      booleanOf(body("owner")).optional().default(false),
    ]),
    // Extract required resources to validate permissions.
    fetchAdminAuthorizedRequiredGroupByNameOrId(body(["group", "groupId"])),
    // Extract secondary resource
    async (request: Request, response: Response, next: NextFunction) => {
      if (request.body.userId) {
        await fetchUnauthorizedRequiredUserByEmailOrId(body("userId"))(
          request,
          response,
          next,
        );
      } else if (request.body.email) {
        // We're possibly trying to update an invited user.
        await fetchUnauthorizedOptionalUserByEmailOrId(body("email"))(
          request,
          response,
          next,
        );
      }
    },
    async (request, response, next) => {
      const user = response.locals.user;
      const group = response.locals.group;

      if (!user) {
        // We can update permissions on invited users, so check for any invited users
        // matching the email address.
        const invitation = await GroupInvites.findOne({
          where: {
            GroupId: response.locals.group.id,
            email: request.body.email,
          },
        });
        if (invitation) {
          const changed =
            invitation.admin !== request.body.admin ||
            invitation.owner !== request.body.owner;
          if (changed) {
            await invitation.update({
              admin: request.body.admin,
              owner: request.body.owner,
            });
            // NOTE: No need to send transactional email for invited user to let them know their permissions have changed.
            return successResponse(
              response,
              "Updated, user group permissions changed.",
            );
          } else {
            return successResponse(
              response,
              "No change, user already added with identical permissions.",
            );
          }
        } else {
          return next(
            new AuthorizationError(
              `Could not find a user with an email of '${request.body.email}'`,
            ),
          );
        }
      }
      const requestUser = response.locals.requestUser;

      const asAdmin = request.body.admin;
      const asOwner = request.body.owner;
      if (!asAdmin && (await isSoleProjectAdmin(group.id, user.id))) {
        return next(
          new UnprocessableError(
            "The sole admin of a project cannot have their admin permissions removed",
          ),
        );
      }
      const { action, permissionChanges, added } =
        await Group.addOrUpdateGroupUser(group, user, asAdmin, asOwner, null);

      if (user.id !== requestUser.id && user.emailConfirmed) {
        // NOTE: Appropriate transactional email
        const permissions: { owner?: boolean; admin?: boolean } = {};
        if (permissionChanges.newAdmin && !permissionChanges.oldAdmin) {
          // User was made admin.
          permissions.admin = true;
        } else if (permissionChanges.oldAdmin && !permissionChanges.newAdmin) {
          // User had admin permissions removed.
          permissions.admin = false;
        }
        if (permissionChanges.newOwner && !permissionChanges.oldOwner) {
          // User had ownership bestowed.
          permissions.owner = true;
        } else if (permissionChanges.oldOwner && !permissionChanges.newOwner) {
          // User had ownership removed.
          permissions.owner = false;
        }

        if (added) {
          // User was added.
          if (user.emailConfirmed) {
            await sendAddedToGroupNotificationEmail(
              user.email,
              group.groupName,
              permissions,
            );
          }
        } else {
          // User was updated.
          if (user.emailConfirmed) {
            await sendUpdatedGroupPermissionsNotificationEmail(
              user.email,
              group.groupName,
              permissions,
            );
          }
        }
      }
      return successResponse(response, action);
    },
  );

  /**
   * @api {delete} /api/v1/groups/users Removes a user from a group.
   * @apiName RemoveUserFromGroup
   * @apiGroup Group
   * @apiDescription This call can remove a user from a group, or revoke their pending invitation. Has to be
   * authenticated by an admin from the group or a user with global write permission.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiBody {String} [group] name of the group (either this or 'groupId' must be specified).
   * @apiBody {Integer} [groupId] id of the group (either this or 'group' must be specified).
   * @apiBody {Integer} [userId] id of the user to remove from the group (must supply either userId or email).
   * @apiBody {String} [email] email of the user to remove from the group (must supply either userId or email).
   * If the email belongs to someone with a pending invitation but no account, the invitation is revoked.
   *
   * @apiUse V1ResponseSuccess
   * @apiUse V1ResponseError
   */
  app.delete(
    `${apiUrl}/users`,
    extractJwtAuthorizedUser,
    validateFields([
      exactlyOneOf(nameOf(body("group")), idOf(body("groupId"))),
      exactlyOneOf(emailOf(body("email")), idOf(body("userId"))),
    ]),
    // Extract required resources to check permissions
    fetchAdminAuthorizedRequiredGroupByNameOrId(body(["group", "groupId"])),
    // Extract secondary resource
    async (request: Request, response: Response, next: NextFunction) => {
      if (request.body.userId) {
        await fetchUnauthorizedRequiredUserByEmailOrId(body("userId"))(
          request,
          response,
          next,
        );
      } else if (request.body.email) {
        // We're trying to remove an invited user.
        await fetchUnauthorizedOptionalUserByEmailOrId(body("email"))(
          request,
          response,
          next,
        );
      }
    },
    async (request: Request, response: Response, next: NextFunction) => {
      let removed = false;
      let wasPending = false;
      if (
        response.locals.user &&
        (await isSoleProjectAdmin(
          response.locals.group.id,
          response.locals.user.id,
        ))
      ) {
        return next(
          new UnprocessableError(
            "The sole admin of a project cannot be removed from it",
          ),
        );
      }
      if (response.locals.user) {
        const success = await Group.removeUserFromGroup(
          response.locals.group,
          response.locals.user,
        );
        removed = success.removed;
        wasPending = success.wasPending;
      }
      if (!removed && request.body.email) {
        // Check to see if the user was just invited, but not added, in which case we can
        // just revoke the invitation.
        const invitation = await GroupInvites.findOne({
          where: {
            GroupId: response.locals.group.id,
            email: request.body.email,
          },
        });
        if (invitation) {
          await invitation.destroy();
          // This user can't have confirmed their email yet, so just send
          await sendRemovedFromInvitedGroupNotificationEmail(
            invitation.email,
            response.locals.group.groupName,
          );
          return successResponse(response, "Removed user group invitation.");
        } else {
          if (!response.locals.user) {
            return next(
              new AuthorizationError(
                `Could not find a user with an email of '${request.body.email}'`,
              ),
            );
          } else {
            return next(
              new ClientError("Failed to remove user from the group."),
            );
          }
        }
      }

      if (removed) {
        // Was this user the last user in the project with trapAction notifications enabled?
        // If so, enable them for the remaining admins, so that someone is always notified.
        const members = await getConfirmedProjectMembers(
          response.locals.group.id,
        );
        if (!members.some(receivesTrapActionEmails)) {
          for (const member of members.filter((member) => member.admin)) {
            const settings =
              member.settings ||
              ({ notificationPreferences: {} } as ApiGroupUserSettings);
            await member.update({
              settings: {
                ...settings,
                notificationPreferences: {
                  ...settings.notificationPreferences,
                  trapActions: true,
                },
              },
            });
          }
        }
      }

      if (removed && !wasPending) {
        if (
          response.locals.user.emailConfirmed &&
          response.locals.user.id !== response.locals.requestUser.id
        ) {
          if (response.locals.user.emailConfirmed) {
            await sendRemovedFromGroupNotificationEmail(
              response.locals.user.email,
              response.locals.group.groupName,
            );
          }
        }
        return successResponse(response, "Removed user from the group.");
      } else if (removed && wasPending) {
        if (response.locals.user.emailConfirmed) {
          await sendRemovedFromInvitedGroupNotificationEmail(
            response.locals.user.email,
            response.locals.group.groupName,
          );
        }
        return successResponse(response, "Removed user group invitation.");
      } else {
        return next(new ClientError("Failed to remove user from the group."));
      }
    },
  );

  /**
   * @api {delete} /api/v1/groups/:groupIdOrName/leave-group Removes the calling user from the group, if they are not the last admin or owner.
   * @apiName UserLeaveGroup
   * @apiGroup Group
   * @apiDescription This call can remove a user from a group. The user must be a member of the group,
   * and cannot be the last admin or the last owner of the group.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiParam {String} groupIdOrName name or id of the group to leave.
   *
   * @apiUse V1ResponseSuccess
   * @apiUse V1ResponseError
   */
  app.delete(
    `${apiUrl}/:groupIdOrName/leave-group`,
    extractJwtAuthorizedUser,
    fetchAuthorizedRequiredGroupByNameOrId(param("groupIdOrName")),
    async (request: Request, response: Response, next: NextFunction) => {
      const requestContext = response.locals as RequestContext;
      const group = requestContext.group as Group;
      const user = requestContext.requestUser;
      const groupUsers = await GroupUsers.findAll({
        where: {
          GroupId: group.id,
          removedAt: { [Op.eq]: null },
        },
      });
      const otherAdmins = groupUsers.filter(
        ({ UserId, admin }) => UserId !== user.id && admin,
      );
      if (otherAdmins.length === 0) {
        return next(new ClientError("Can't remove last admin from group."));
      }

      const otherOwners = groupUsers.filter(
        ({ UserId, owner }) => UserId !== user.id && owner,
      );
      if (otherOwners.length === 0) {
        return next(new ClientError("Can't remove last owner from group."));
      }

      const thisGroupUser = groupUsers.find(({ UserId }) => UserId === user.id);

      const actualUser = await User.findByPk(user.id);
      if (actualUser.emailConfirmed) {
        await sendLeftGroupNotificationEmail(
          actualUser.email,
          response.locals.group.groupName,
        );
      }

      // NOTE: Just mark as removed, actually remove at the end of the billing cycle.
      await thisGroupUser.update({
        removedAt: new Date(),
      });
      return successResponse(response, "User left the group.");
    },
  );

  /**
   * @api {post} /api/v1/groups/:groupIdOrName/station Add a single station.
   * @apiName CreateStation
   * @apiGroup Station
   * @apiDescription Create a single station.  Requires admin access to the group.  Fails if an active station
   * with the same name already exists in the group during the station's time window.  If the new station is very
   * close to another active station, it is still created, but a warning is returned.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiParam {Integer|String} groupIdOrName Group name or group id
   * @apiInterface {apiBody::ApiCreateSingleStationDataBody} station ApiStation
   * @apiBody {Date} [from-date=now] Start (active from) date/time for the new station as ISO timestamp (e.g. '2021-05-19T02:45:01.236Z')
   * @apiBody {Date} [until-date] End (retirement) date/time for the new station as ISO timestamp (e.g. '2021-05-19T02:45:01.236Z')
   * @apiBody {Boolean} [automatic=false] Station is treated as automatically created, such that the from/until dates are flexible and can be moved if earlier
   * recordings are seen.
   *
   * @apiUse V1ResponseSuccess
   * @apiSuccess {Integer} stationId StationId id of new station.
   * @apiSuccess {String[]} [warnings] Present if the new station is close to other active stations.
   * @apiUse V1ResponseError
   */
  app.post(
    `${apiUrl}/:groupIdOrName/station`,
    extractJwtAuthorizedUser,
    validateFields([
      nameOrIdOf(param("groupIdOrName")),
      body("station").exists().custom(jsonSchemaOf(ApiCreateStationDataSchema)),
      body("from-date").isISO8601().toDate().optional(),
      booleanOf(body("automatic")).optional().default(false),
      body("until-date").isISO8601().toDate().optional(),
    ]),
    fetchAdminAuthorizedRequiredGroupByNameOrId(param("groupIdOrName")),
    parseJSONField(body("station")),
    async (request: Request, response: Response, next: NextFunction) => {
      const { name, lat, lng } = response.locals.station;
      const groupId = response.locals.group.id;
      const userId = response.locals.requestUser.id;
      const location = { lat, lng };
      const fromTime = request.body["from-date"] || new Date();
      const untilTime = request.body["until-date"];
      const proximityWarnings = [];

      const activeStationsInTimeWindow =
        await Station.activeInGroupDuringTimeRange(
          groupId,
          fromTime,
          untilTime,
        );
      for (const existingStation of activeStationsInTimeWindow) {
        if (
          latLngApproxDistance(existingStation.location, location) <
          MIN_STATION_SEPARATION_METERS
        ) {
          proximityWarnings.push(
            `New location is too close to ${existingStation.name} (#${existingStation.id}) - recordings may be incorrectly matched`,
          );
        }
      }

      const nameCollision = activeStationsInTimeWindow.find(
        (existingStation) => existingStation.name === name,
      );
      if (nameCollision) {
        return next(
          new ClientError(
            `An active location with that name already exists in the time window ${fromTime.toISOString()} - ${
              (untilTime && untilTime.toISOString()) || "now"
            }.`,
          ),
        );

        // NOTE: Alternate behaviour: We rename any existing station in the active range that has the same name.
        // await nameCollision.update({ name: `${nameCollision.name}_moved` });
      }

      const station = await Station.create({
        name,
        location,
        activeAt: fromTime,
        retiredAt: untilTime || null,
        automatic: request.body.automatic || false,
        lastUpdatedById: userId,
        GroupId: groupId,
      });
      return successResponse(response, "Created station", {
        stationId: station.id,
        ...(proximityWarnings.length && { warnings: proximityWarnings }),
      });
    },
  );

  /**
   * @api {get} /api/v1/groups/:groupIdOrName/station/:stationName Get station by name in group
   * @apiName GetStationInGroup
   * @apiGroup Station
   * @apiDescription Get an *active* station by name in a group.  If the station is looked up by id instead of
   * name, retired stations are also returned unless `only-active` is set.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiParam {Integer|String} groupIdOrName Group name or group id
   * @apiParam {Integer|String} stationName Station name or station id
   * @apiQuery {Boolean} [only-active=false] When looking up by station id, only return the station if it is active.
   *
   * @apiUse V1ResponseSuccess
   * @apiInterface {apiSuccess::ApiStationResponseSuccess} station Station.
   * @apiUse V1ResponseError
   */
  app.get(
    `${apiUrl}/:groupIdOrName/station/:stationName`,
    extractJwtAuthorizedUser,
    validateFields([
      nameOrIdOf(param("groupIdOrName")),
      nameOrIdOf(param("stationName")),
      query("view-mode").optional().equals("user"),
      query("only-active").default(false).isBoolean().toBoolean(),
    ]),
    // NOTE: Need this to get a "user not in group" error, otherwise would just get a "no such station" error
    fetchAuthorizedRequiredGroupByNameOrId(param("groupIdOrName")),
    fetchAuthorizedRequiredStationByNameInGroup(
      param("groupIdOrName"),
      param("stationName"),
    ),
    async (_request: Request, response: Response) => {
      return successResponse(response, "Got station", {
        station: mapStation(response.locals.station),
      });
    },
  );

  /**
   * @api {get} /api/v1/groups/:groupIdOrName/stations Retrieves all stations from a group, including retired ones.
   * @apiName GetStationsForGroup
   * @apiGroup Group
   * @apiDescription A group member or an admin member with globalRead permissions can view stations that belong
   * to a group.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiParam {Integer|String} groupIdOrName Group name or group id
   * @apiQuery {Boolean} [only-active=false] Returns both retired and active stations by default.  Set true to only
   * return currently active stations.
   * @apiQuery {Boolean} [with-recordings=false] Returns automatic stations without recordings by default.  Set true to only
   * return automatic stations with recordings (stations can have no recordings if they were deleted).
   *
   * @apiUse V1ResponseSuccess
   * @apiInterface {apiSuccess::ApiStationResponseSuccess} stations Array of ApiStationResponse[] showing details of stations in group
   * @apiSuccessExample {JSON} ApiStationResponse:
   * [{
   *   "groupId": 1338,
   *   "groupName": "My group",
   *   "createdAt": "2021-08-27T21:04:35.851Z",
   *   "activeAt": "2021-08-27T21:04:35.851Z",
   *   "id": 415,
   *   "lastUpdatedById": 2069,
   *   "location":  {
   *    "lat": -45.0, "lng": 172.9
   *   },
   *   "name": "station1",
   *   "automatic": false,
   *   "updatedAt": "2021-08-27T21:04:35.855Z"
   * }]
   * @apiUse V1ResponseError
   */
  app.get(
    `${apiUrl}/:groupIdOrName/stations`,
    extractJwtAuthorizedUser,
    validateFields([
      nameOrIdOf(param("groupIdOrName")),
      query("view-mode").optional().equals("user"),
      query("only-active").default(false).isBoolean().toBoolean(),
      query("with-recordings").default(false).isBoolean().toBoolean(),
    ]),
    // NOTE: Need this to get a "user not in group" error, otherwise would just get a "no such station" error
    fetchAuthorizedRequiredGroupByNameOrId(param("groupIdOrName")),
    fetchAuthorizedRequiredStationsForGroup(param("groupIdOrName")),
    async (_request: Request, response: Response) => {
      const stations = await response.locals.stations;
      return successResponse(response, "Got stations for group", {
        stations: mapStations(stations),
      });
    },
  );

  /**
   * @api {patch} /api/v1/groups/:groupIdOrName/my-settings Update group settings for the current user.
   * @apiName UpdateMyGroupSettings
   * @apiGroup Group
   * @apiDescription Update the settings for a group specific to the current user, specified by the group name or group ID.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiParam {Integer|String} groupIdOrName Group name or group ID.
   * @apiInterface {apiBody::ApiGroupUserSettingsBody} settings New user-specific settings data, according to the `ApiGroupUserSettingsSchema`.
   *
   * @apiSuccess {String} message Success message indicating settings update for the user.
   * @apiUse V1ResponseError
   */
  app.patch(
    `${apiUrl}/:groupIdOrName/my-settings`,
    extractJwtAuthorizedUser,
    validateFields([
      nameOrIdOf(param("groupIdOrName")),
      body("settings")
        .exists()
        .custom(jsonSchemaOf(ApiGroupUserSettingsSchema)),
    ]),
    fetchAuthorizedRequiredGroupByNameOrId(param("groupIdOrName")),
    parseJSONField(body("settings")),
    async (_request: Request, response: Response, next: NextFunction) => {
      const groupUser = await GroupUsers.findOne({
        where: {
          GroupId: response.locals.group.id,
          UserId: response.locals.requestUser.id,
          removedAt: { [Op.eq]: null },
          pending: { [Op.eq]: null },
        },
      });
      const settings = response.locals.settings as ApiGroupUserSettings;
      if (settings.notificationPreferences?.trapActions === false) {
        // Someone needs to be notified of trap actions at all times, so at least one other user must
        // still be opted in.
        const members = await getConfirmedProjectMembers(
          response.locals.group.id,
        );
        const others = members.filter(
          (member) => member.UserId !== response.locals.requestUser.id,
        );
        if (!others.some(receivesTrapActionEmails)) {
          return next(
            new UnprocessableError(
              "At least one user in a project must receive trap action notifications",
            ),
          );
        }
      }

      if (
        !groupUser.settings &&
        settings.notificationPreferences?.trapActions === undefined
      ) {
        // A user without any saved settings is notified of trap actions by default, so keep that
        // when settings are first stored, rather than silently opting them out.
        settings.notificationPreferences = {
          ...settings.notificationPreferences,
          trapActions: true,
        };
      }

      await groupUser.update(
        {
          settings,
        },
        {
          where: {
            UserId: response.locals.requestUser.id,
          },
        },
      );
      return successResponse(response, "Updated group settings for user");
    },
  );

  /**
   * @api {patch} /api/v1/groups/:groupIdOrName/group-settings Update group settings.
   * @apiName UpdateGroupSettings
   * @apiGroup Group
   * @apiDescription Update the settings for a group specified by the group name or group ID.  Requires admin
   * access to the group.  The supplied settings are merged into the existing settings, rather than replacing them.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiParam {Integer|String} groupIdOrName Group name or group ID.
   * @apiInterface {apiBody::ApiGroupSettingsBody} settings Group settings to update.
   *
   * @apiSuccess {String} message Success message indicating settings update.
   * @apiUse V1ResponseError
   */
  app.patch(
    `${apiUrl}/:groupIdOrName/group-settings`,
    extractJwtAuthorizedUser,
    validateFields([
      nameOrIdOf(param("groupIdOrName")),
      body("settings").exists().custom(jsonSchemaOf(ApiGroupSettingsSchema)),
    ]),
    fetchAdminAuthorizedRequiredGroupByNameOrId(param("groupIdOrName")),
    parseJSONField(body("settings")),
    async (_request: Request, response: Response) => {
      const existingSettings = response.locals.group.settings || {};
      await response.locals.group.update({
        settings: { ...existingSettings, ...response.locals.settings },
      });
      return successResponse(response, "Updated group settings");
    },
  );

  /**
   * @api {post} /api/v1/groups/:groupIdOrName/accept-invitation Accept an invitation to join a group.
   * @apiName AcceptGroupInvitation
   * @apiGroup Group
   * @apiDescription Accepts a pending invitation for the requesting user to join the group.  The invitation
   * can be identified by the token from the invitation email, or, if no token is supplied, by the
   * requesting user's email address.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiParam {Integer|String} groupIdOrName Group name or group ID.
   * @apiBody {String} [acceptGroupInviteJWT] Token from the invitation email.  Must be for the group in the url.
   * @apiQuery {Boolean} [existing-member=false] Set when the token is for a new-user invitation but is being
   * redeemed by an existing user.  Skips the check that the invitation email matches the requesting user's email.
   *
   * @apiUse V1ResponseSuccess
   * @apiUse V1ResponseError
   */
  app.post(
    `${apiUrl}/:groupIdOrName/accept-invitation`,
    extractJwtAuthorizedUser,
    validateFields([
      nameOrIdOf(param("groupIdOrName")),
      body("acceptGroupInviteJWT").optional(),
      query("existing-member").optional().default(false),
    ]),
    async (request, response, next) => {
      if (request.body.acceptGroupInviteJWT) {
        // Decode the JWT token, get the email, userId for the token.
        await extractJWTInfo(body("acceptGroupInviteJWT"))(
          request,
          response,
          next,
        );
      } else {
        next();
      }
    },
    fetchUnauthorizedRequiredGroupByNameOrId(param("groupIdOrName")),
    async (_request, response, next) => {
      if (response.locals.tokenInfo) {
        if (
          (response.locals.tokenInfo._type &&
            response.locals.tokenInfo._type === "invite-new-user") ||
          response.locals.tokenInfo._type === "invite-existing-user"
        ) {
          // Make sure url group matches token group.
          if (response.locals.group.id !== response.locals.tokenInfo.group) {
            return next(new AuthorizationError("Token does not match group"));
          }
          next();
        } else {
          return next(new AuthorizationError("Invalid token type"));
        }
      } else {
        next();
      }
    },
    async (request, response, next) => {
      if (response.locals.tokenInfo) {
        if (response.locals.tokenInfo._type === "invite-new-user") {
          await fetchUnauthorizedRequiredInvitationById(
            response.locals.tokenInfo.id,
          )(request, response, next);
        } else if (response.locals.tokenInfo._type === "invite-existing-user") {
          if (response.locals.requestUser.id !== response.locals.tokenInfo.id) {
            return next(
              new AuthorizationError("Token does not match redeeming user"),
            );
          }
          await fetchUnauthorizedRequiredUserById(response.locals.tokenInfo.id)(
            request,
            response,
            next,
          );
        }
      } else {
        next();
      }
    },
    async (request: Request, response: Response, next: NextFunction) => {
      // FIXME: Failure cases:
      // if (!inviter) {
      //   return next(new UnprocessableError("Inviting user no longer exists"));
      // }
      // if (!user) {
      //   return next(new UnprocessableError("User no longer exists"));
      // }
      // if (!group) {
      //   return next(new UnprocessableError("Group no longer exists"));
      // }

      const actualUser = await User.findByPk(response.locals.requestUser.id);

      const tokenInfo = response.locals.tokenInfo as {
        _type: "invite-new-user" | "invite-existing-user";
        id: UserId | GroupInvitationId;
        group: GroupId;
      };

      // Check if we're calling this as a user without token
      let invitation: GroupInvites;
      if (!tokenInfo) {
        invitation = await GroupInvites.findOne({
          where: {
            GroupId: response.locals.group.id,
            email: actualUser.email,
          },
        });
      } else {
        if (tokenInfo._type === "invite-new-user") {
          invitation = response.locals.groupinvite as GroupInvites;
          if (!request.query["existing-member"]) {
            if (invitation.email !== actualUser.email) {
              await invitation.destroy();
              return next(
                new AuthorizationError(
                  "Invitation was sent to a different email address",
                ),
              );
            }
          }
        }
      }
      if (invitation) {
        const { added } = await Group.addOrUpdateGroupUser(
          response.locals.group,
          actualUser,
          invitation.admin,
          invitation.owner,
          null,
        );
        if (added && actualUser.emailConfirmed) {
          const permissions: { owner?: boolean; admin?: boolean } = {};
          if (invitation.admin) {
            permissions.admin = true;
          }
          if (invitation.owner) {
            permissions.owner = true;
          }
          await sendAddedToGroupNotificationEmail(
            actualUser.email,
            response.locals.group.groupName,
            permissions,
          );
        }
        await invitation.destroy();
      } else {
        const pendingUser = await GroupUsers.findOne({
          where: {
            UserId: response.locals.requestUser.id,
            GroupId: response.locals.group.id,
            removedAt: { [Op.eq]: null },
            pending: "invited",
          },
        });
        if (!pendingUser) {
          return next(new AuthorizationError("Invite no longer exists"));
        }
        await pendingUser.update({ pending: null });
        if (actualUser.emailConfirmed) {
          const permissions: { owner?: boolean; admin?: boolean } = {};
          if (pendingUser.admin) {
            permissions.admin = true;
          }
          if (pendingUser.owner) {
            permissions.owner = true;
          }
          await sendAddedToGroupNotificationEmail(
            actualUser.email,
            response.locals.group.groupName,
            permissions,
          );
        }
      }
      // TODO: Should the inviting user receive an email to let them know that the user has accepted their invitation?
      return successResponse(response, "Joined group");
    },
  );

  if (config.server.loggerLevel === "debug") {
    // For front-end debug purposes
    app.post(
      `${apiUrl}/:groupIdOrName/get-invite-user-token`,
      extractJwtAuthorizedUser,
      validateFields([
        nameOrIdOf(param("groupIdOrName")),
        emailOf(body("email")).exists(),
        booleanOf(body("admin")).default(false),
        booleanOf(body("owner")).default(false),
      ]),
      fetchAdminAuthorizedRequiredGroupByNameOrId(param("groupIdOrName")),
      fetchUnauthorizedOptionalUserByEmailOrId(body("email")),
      async (request: Request, response: Response, next: NextFunction) => {
        let token: string;
        const group = response.locals.group;
        const user = response.locals.user;
        const _makeAdmin = request.body.admin;
        const _makeOwner = request.body.owner;
        const _requestUser = response.locals.requestUser;
        const email = request.body.email.toLowerCase().trim();
        if (!user) {
          // If the user isn't a member, there should be an invitation created,
          // and we want to get the token for that invitation.
          const existingInvite = await GroupInvites.findOne({
            where: { email },
          });
          if (!existingInvite) {
            return next(new AuthorizationError("Invite doesn't exist"));
          }
          token = getInviteToGroupToken(existingInvite.id, group.id, email);
          // Should we be able to revoke email invites?
        } else {
          const existingGroupUser = await GroupUsers.findOne({
            where: {
              UserId: user.id,
              GroupId: group.id,
              pending: "invited",
              removedAt: { [Op.eq]: null },
            },
          });
          if (existingGroupUser) {
            token = getInviteToGroupTokenExistingUser(user.id, group.id);
          } else {
            return next(new AuthorizationError("Invite doesn't exist"));
          }
        }
        return successResponse(response, "Got invite token", {
          token,
        });
      },
    );
  }

  /**
   * @api {post} /api/v1/groups/:groupIdOrName/invite-user Invite a user to join a group.
   * @apiName InviteUserToGroup
   * @apiGroup Group
   * @apiDescription Sends an email inviting a person to join the group.  The person may or may not already
   * have an account.  The invitation is accepted by following the link in the email.  Requires admin access
   * to the group.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiParam {Integer|String} groupIdOrName Group name or group ID.
   * @apiBody {String} email Email address of the person to invite.
   * @apiBody {Boolean} [admin=false] Give the invited user administrator access to the group.
   * @apiBody {Boolean} [owner=false] Make the invited user an owner of the group.
   *
   * @apiUse V1ResponseSuccess
   * @apiUse V1ResponseError
   */
  app.post(
    `${apiUrl}/:groupIdOrName/invite-user`,
    extractJwtAuthorizedUser,
    validateFields([
      nameOrIdOf(param("groupIdOrName")),
      emailOf(body("email")).exists(),
      booleanOf(body("admin")).default(false),
      booleanOf(body("owner")).default(false),
    ]),
    fetchAdminAuthorizedRequiredGroupByNameOrId(param("groupIdOrName")),
    fetchUnauthorizedOptionalUserByEmailOrId(body("email")),
    async (request: Request, response: Response, next: NextFunction) => {
      const group = response.locals.group;
      const user = response.locals.user;
      const makeAdmin = request.body.admin;
      const email = request.body.email.toLowerCase().trim();
      const makeOwner = request.body.owner;
      const requestUser = response.locals.requestUser;
      // NOTE - send email to user with token to join group, expiring in 1 week.
      if (!user) {
        // If the user isn't a member, email them and invite them to create an account, with a special link to
        // accept which will then add them to the group when the account is created.
        const invitation = await GroupInvites.create({
          email,
          invitedBy: requestUser.id,
          GroupId: group.id,
          admin: makeAdmin,
          owner: makeOwner,
        });
        const token = getInviteToGroupToken(invitation.id, group.id, email);
        const actualRequestUser = await User.findByPk(requestUser.id);
        const sendSuccess = await sendGroupInviteNewMemberEmail(
          token,
          actualRequestUser.email,
          group.groupName,
          actualRequestUser.userName,
          email,
        );
        if (!sendSuccess) {
          await invitation.destroy();
          return next(new ClientError("Failed to send group invitation"));
        }
        // Should we be able to revoke email invites?
      } else {
        const existingGroupUser = await GroupUsers.findOne({
          where: {
            UserId: user.id,
            GroupId: group.id,
            removedAt: { [Op.eq]: null },
          },
        });
        if (existingGroupUser && existingGroupUser.pending === null) {
          return next(
            new UnprocessableError("User is already a member of group"),
          );
        }
        if (
          existingGroupUser === null ||
          (existingGroupUser && existingGroupUser.pending !== null)
        ) {
          await Group.addOrUpdateGroupUser(
            group,
            user,
            makeAdmin,
            makeOwner,
            "invited",
          );
          const token = getInviteToGroupTokenExistingUser(user.id, group.id);
          const actualRequestUser = await User.findByPk(requestUser.id);
          let sendSuccess: boolean;
          if (actualRequestUser.emailConfirmed) {
            sendSuccess = await sendGroupInviteExistingMemberEmail(
              token,
              actualRequestUser.email,
              group.groupName,
              actualRequestUser.userName,
              email,
            );
          } else {
            // Still send the user an email, but send it as if they are not a current member.
            sendSuccess = await sendGroupInviteNewMemberEmail(
              token,
              actualRequestUser.email,
              group.groupName,
              actualRequestUser.userName,
              email,
            );
          }
          if (!sendSuccess) {
            await Group.removeUserFromGroup(group, user);
            return next(new ClientError("Failed to send group invitation"));
          }
        }
      }
      return successResponse(response, "Invited user to group");
    },
  );

  /**
   * @api {get} /api/v1/groups/:groupIdOrName/actions List current device user-action requests for a project
   * @apiName GetGroupDeviceActions
   * @apiGroup Device
   * @apiDescription Returns the most recent user-action request for each device in the project that has one.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiParam {Integer|String} groupIdOrName Group name or group id
   *
   * @apiUse V1ResponseSuccess
   * @apiSuccess {Object[]} actions The latest action for each device.
   * @apiSuccess {String} actions.uuid Id of the action.
   * @apiSuccess {Integer} actions.deviceId Id of the device the action was requested for.
   * @apiSuccess {String} actions.deviceName Name of the device.
   * @apiSuccess {String} actions.status Current status of the action.
   * @apiSuccess {Object[]} actions.history History of status changes for the action.
   * @apiSuccess {String} actions.createdAt ISO timestamp of when the action was requested.
   * @apiSuccess {String} actions.updatedAt ISO timestamp of the last update to the action.
   * @apiSuccess {Integer} [actions.recordingId] Id of the recording associated with the action, if any.
   * @apiUse V1ResponseError
   */
  app.get(
    `${apiUrl}/:groupIdOrName/actions`,
    extractJwtAuthorizedUser,
    validateFields([nameOrIdOf(param("groupIdOrName"))]),
    fetchAuthorizedRequiredGroupByNameOrId(param("groupIdOrName")),
    async (_request, response) => {
      // Only the latest action per device is relevant here (e.g. for showing
      // outstanding/failed trap actions) - a device can have many actions
      // over its lifetime, but older ones are superseded once a newer one is
      // created for the same device.
      const actions = await DeviceAction.findAll({
        attributes: [
          [
            Sequelize.literal(
              'DISTINCT ON ("DeviceAction"."DeviceId") "DeviceAction"."DeviceId"',
            ),
            "DeviceId",
          ],
          "id",
          "history",
          "status",
          "createdAt",
          "updatedAt",
          "RecordingId",
        ],
        include: [
          {
            model: Device,
            required: true,
            where: {
              GroupId: response.locals.group.id,
            },
            attributes: ["deviceName"],
          },
        ],
        order: [
          ["DeviceId", "ASC"],
          ["updatedAt", "DESC"],
        ],
      });
      return successResponse(response, "Got device actions for project", {
        actions: actions.map((action) => {
          return {
            uuid: action.id,
            history: action.history,
            status: action.status,
            deviceId: action.DeviceId,
            deviceName: action.Device.deviceName,
            createdAt: action.createdAt.toISOString(),
            updatedAt: action.updatedAt.toISOString(),
            recordingId: action.RecordingId,
          } as ApiDeviceAction;
        }),
      });
    },
  );

  /**
   * @api {get} /api/v1/groups/:groupIdOrName/devices-with-traps Retrieves all devices for a group that have an active trap config.
   * @apiName GetDevicesWithTrapForGroup
   * @apiGroup Group
   * @apiDescription A group member or an admin member with globalRead permissions can view devices that belong
   * to a group that have an active trap configuration.
   *
   * @apiUse V1UserAuthorizationHeader
   *
   * @apiParam {String|Integer} groupIdOrName group id or group name
   * @apiQuery {Boolean} [only-active=true] Only return active devices.  Set to `false` to include inactive devices.
   *
   * @apiUse V1ResponseSuccess
   * @apiInterface {apiSuccess::ApiGroupDevicesResponseSuccess} devices List of devices with traps associated with the group
   * @apiSuccess {Object[]} settings The current settings of each device in `devices`, in the same order.
   * @apiUse DevicesList
   * @apiUse V1ResponseError
   */
  app.get(
    `${apiUrl}/:groupIdOrName/devices-with-traps`,
    extractJwtAuthorizedUser,
    validateFields([
      nameOrIdOf(param("groupIdOrName")),
      booleanOf(query("only-active")).optional().default(true),
    ]),
    fetchAuthorizedRequiredGroupByNameOrId(param("groupIdOrName")),
    async (request, response) => {
      const groupId = response.locals.group.id;
      const deviceWhere: WhereOptions<Device> = { GroupId: groupId };
      if (request.query["only-active"]) {
        deviceWhere.active = true;
      }
      // Traps: get all devices with a latest device history where comms is enabled, running an
      // output that controls a trap.
      const latestDeviceHistories = await DeviceHistory.findAll({
        attributes: [
          [
            Sequelize.literal(
              'DISTINCT ON ("DeviceHistory"."DeviceId") "DeviceHistory"."DeviceId"',
            ),
            "DeviceId",
          ],
          "settings",
          "id",
        ],
        where: {
          [Op.and]: [
            Sequelize.literal(
              `("DeviceHistory".settings->'comms'->>'enabled')::boolean = true`,
            ),
            Sequelize.literal(
              `"DeviceHistory".settings->'comms'->>'mode' IN ('${DeviceCommsMode.TrapControl}', '${DeviceCommsMode.Simple}')`,
            ),
          ],
        },
        include: [
          {
            where: deviceWhere,
            model: Device,
            required: true,
          },
        ],
        order: [
          ["DeviceId", "ASC"],
          ["fromDateTime", "DESC"],
        ],
      });
      const devices = latestDeviceHistories.map(
        (deviceHistoryItem) => deviceHistoryItem.Device,
      ) as Device[];
      return successResponse(response, "Got enabled traps for project", {
        devices: mapDevicesResponse(devices, false),
        settings: latestDeviceHistories.map((item) => item.settings),
      });
    },
  );
}
