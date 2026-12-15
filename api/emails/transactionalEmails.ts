import { embedImage } from "@/emails/htmlEmailUtils.js";
import {
  createEmailWithTemplate,
  urlNormaliseName,
  type EmailImageAttachment,
} from "@/emails/htmlEmailUtils.js";
import { sendEmail } from "@/emails/sendEmail.js";
import config from "@config";
import Handlebars from "handlebars";
import logger from "@/logging.js";
import type { DeviceId, StationId } from "@typedefs/api/common.js";
import type {
  GroupedServiceErrors,
  SeverityEventSummary,
} from "@/scripts/report-service-errors.js";
import { flatClassifications } from "@/classifications/classifications.js";

const commonAttachments = async (): Promise<EmailImageAttachment[]> => {
  const attachments: EmailImageAttachment[] = [];
  await embedImage("cacophony-logo", attachments, "cacophony-logo.svg");
  return attachments;
};

const commonInterpolants = () => {
  return {
    cacophonyBrowseUrl: config.server.browseUrl,
    cacophonyDisplayUrl: config.server.browseUrl.replace(/^https?:\/\//, ""),
  };
};

const getPermissions = (permissions: { owner?: boolean; admin?: boolean }) => {
  const madeOwner = typeof permissions.owner === "boolean" && permissions.owner;
  const removedOwner =
    typeof permissions.owner === "boolean" && !permissions.owner;
  const madeAdmin = typeof permissions.admin === "boolean" && permissions.admin;
  const removedAdmin =
    typeof permissions.admin === "boolean" && !permissions.admin;
  return { madeAdmin, madeOwner, removedAdmin, removedOwner };
};
// const emailSettingsUrl = `${cacophonyBrowseUrl}/${urlNormaliseGroupName(groupName)}/settings`;
// const stationUrl = `${cacophonyBrowseUrl}/${urlNormaliseGroupName(groupName)}/station/${urlNormaliseGroupName(stationName)}`;
// const recordingUrl = `${cacophonyBrowseUrl}/${urlNormaliseGroupName(groupName)}/station/${urlNormaliseGroupName(stationName)}/recording/${recordingId}/track/${trackId}`;

export const sendWelcomeEmailConfirmationEmail = async (
  emailConfirmationToken: string,
  userEmailAddress: string,
): Promise<boolean> => {
  try {
    const common = commonInterpolants();
    const emailConfirmationUrl = `${
      common.cacophonyBrowseUrl
    }/confirm-account-email/${emailConfirmationToken.replace(/\./g, ":")}`;
    const { text, html } = await createEmailWithTemplate(
      "welcome-confirm-email.html",
      { emailConfirmationUrl, ...common },
    );
    return await sendEmail(
      html,
      text,
      userEmailAddress,
      "🔧 Finish setting up your new Cacophony Monitoring account",
      await commonAttachments(),
    );
  } catch (e) {
    logger.error("%s", e);
  }
};

export const sendWelcomeEmailWithGroupsAdded = async (
  userEmailAddress: string,
  groupNamesAdded: string[],
): Promise<boolean> => {
  try {
    const common = commonInterpolants();
    const { text, html } = await createEmailWithTemplate(
      "welcome-with-groups.html",
      { groupNamesAdded, ...common },
    );
    return await sendEmail(
      html,
      text,
      userEmailAddress,
      "🎉 Welcome to your new Cacophony Monitoring account!",
      await commonAttachments(),
    );
  } catch (e) {
    logger.error("%s", e);
  }
};

export const sendEmailConfirmationEmailLegacyUser = async (
  emailConfirmationToken: string,
  userEmailAddress: string,
): Promise<boolean> => {
  try {
    const common = commonInterpolants();
    const emailConfirmationUrl = `${
      common.cacophonyBrowseUrl
    }/confirm-account-email/${emailConfirmationToken.replace(/\./g, ":")}`;
    const { text, html } = await createEmailWithTemplate(
      "confirm-email-legacy-user.html",
      { emailConfirmationUrl, ...common },
    );
    return await sendEmail(
      html,
      text,
      userEmailAddress,
      "🔧 Confirm your Cacophony Monitoring account email address",
      await commonAttachments(),
    );
  } catch (e) {
    logger.error("%s", e);
  }
};

export const sendChangedEmailConfirmationEmail = async (
  emailConfirmationToken: string,
  userEmailAddress: string,
) => {
  const common = commonInterpolants();
  const emailConfirmationUrl = `${
    common.cacophonyBrowseUrl
  }/confirm-account-email/${emailConfirmationToken.replace(/\./g, ":")}`;
  const { text, html } = await createEmailWithTemplate(
    "confirm-email-change.html",
    {
      emailConfirmationUrl,
      ...common,
      newAccountEmailAddress: userEmailAddress,
    },
  );
  return await sendEmail(
    html,
    text,
    userEmailAddress,
    "🔧 Confirm your email change for Cacophony Monitoring",
    await commonAttachments(),
  );
};

export const sendGroupInviteExistingMemberEmail = async (
  existingAccountJoinGroupToken: string,
  requesterEmailAddress: string,
  requestGroupName: string,
  requesterUserName: string,
  userEmailAddress: string,
) => {
  const common = commonInterpolants();
  const existingAccountJoinGroupUrl = `${
    common.cacophonyBrowseUrl
  }/accept-invite/${existingAccountJoinGroupToken.replace(
    /\./g,
    ":",
  )}?existing-member=1`;
  const { text, html } = await createEmailWithTemplate(
    "group-invite-existing-member.html",
    {
      existingAccountJoinGroupUrl,
      requestGroupName,
      requesterUserName,
      requesterEmailAddress,
      ...common,
    },
  );
  return await sendEmail(
    html,
    text,
    userEmailAddress,
    "You've been invited to join a project on Cacophony Monitoring",
    await commonAttachments(),
  );
};

export const sendGroupInviteNewMemberEmail = async (
  newMemberJoinGroupToken: string,
  requesterEmailAddress: string,
  requestGroupName: string,
  requesterUserName: string,
  userEmailAddress: string,
) => {
  const common = commonInterpolants();
  const signupAndJoinGroupUrl = `${
    common.cacophonyBrowseUrl
  }/register?nextUrl=/accept-invite/${newMemberJoinGroupToken.replace(
    /\./g,
    ":",
  )}`;
  const existingAccountJoinGroupUrl = `${
    common.cacophonyBrowseUrl
  }/accept-invite/${newMemberJoinGroupToken.replace(
    /\./g,
    ":",
  )}?existing-member=1`;
  const { text, html } = await createEmailWithTemplate(
    "group-invite-new-member.html",
    {
      signupAndJoinGroupUrl,
      existingAccountJoinGroupUrl,
      requestGroupName,
      requesterEmailAddress,
      requesterUserName,
      ...common,
    },
  );
  return await sendEmail(
    html,
    text,
    userEmailAddress,
    "You've been invited to join a project on Cacophony Monitoring",
    await commonAttachments(),
  );
};

export const sendAddedToGroupNotificationEmail = async (
  userEmailAddress: string,
  groupNameAdded: string,
  permissions: { owner?: boolean; admin?: boolean },
) => {
  const { text, html } = await createEmailWithTemplate(
    "added-to-group-notification.html",
    {
      groupNameAdded,
      ...getPermissions(permissions),
      ...commonInterpolants(),
      groupUrl: urlNormaliseName(groupNameAdded),
    },
  );
  const subject = `👌 You've been accepted to '${groupNameAdded}'`;

  return await sendEmail(
    html,
    text,
    userEmailAddress,
    subject,
    await commonAttachments(),
  );
};

export const sendUpdatedGroupPermissionsNotificationEmail = async (
  userEmailAddress: string,
  groupName: string,
  permissions: { owner?: boolean; admin?: boolean },
) => {
  const { text, html } = await createEmailWithTemplate(
    "updated-to-group-permissions-notification.html",
    {
      groupName,
      ...getPermissions(permissions),
      ...commonInterpolants(),
      groupUrl: urlNormaliseName(groupName),
    },
  );
  const subject = `Your status in the group '${groupName}' has changed`;
  return await sendEmail(
    html,
    text,
    userEmailAddress,
    subject,
    await commonAttachments(),
  );
};

export const sendRemovedFromGroupNotificationEmail = async (
  userEmailAddress: string,
  groupNameRemoved: string,
) => {
  const { text, html } = await createEmailWithTemplate(
    "removed-from-group-notification.html",
    { groupNameRemoved, ...commonInterpolants() },
  );

  const subject = `❗️You've been removed from '${groupNameRemoved}'`;
  return await sendEmail(
    html,
    text,
    userEmailAddress,
    subject,
    await commonAttachments(),
  );
};

export const sendLeftGroupNotificationEmail = async (
  userEmailAddress: string,
  groupNameRemoved: string,
) => {
  const { text, html } = await createEmailWithTemplate(
    "left-group-notification.html",
    { groupNameRemoved, ...commonInterpolants() },
  );

  const subject = `❗️You've left '${groupNameRemoved}'`;
  return await sendEmail(
    html,
    text,
    userEmailAddress,
    subject,
    await commonAttachments(),
  );
};

export const sendRemovedFromInvitedGroupNotificationEmail = async (
  userEmailAddress: string,
  groupNameRemoved: string,
) => {
  const { text, html } = await createEmailWithTemplate(
    "removed-from-invited-group-notification.html",
    { groupNameRemoved, ...commonInterpolants() },
  );

  const subject = `❗️You've been uninvited from '${groupNameRemoved}'`;
  return await sendEmail(
    html,
    text,
    userEmailAddress,
    subject,
    await commonAttachments(),
  );
};

export const sendGroupMembershipRequestEmail = async (
  acceptToGroupToken: string,
  requesterEmailAddress: string,
  requesterUserName: string,
  requestGroupName: string,
  userEmailAddress: string,
) => {
  const common = commonInterpolants();
  const acceptToGroupUrl = `${
    common.cacophonyBrowseUrl
  }/confirm-project-membership-request/${acceptToGroupToken.replace(/\./g, ":")}`;
  const { text, html } = await createEmailWithTemplate(
    "group-membership-request.html",
    {
      acceptToGroupUrl,
      requestGroupName,
      requesterEmailAddress,
      requesterUserName,
      ...common,
    },
  );
  return await sendEmail(
    html,
    text,
    userEmailAddress,
    `A Cacophony Monitoring user wants to join your '${requestGroupName}' project`,
    await commonAttachments(),
  );
};

export const sendStoppedDevicesReportEmail = async (
  groupName: string,
  stoppedDevicesList: {
    deviceName: string;
    batteryLevel?: number;
    hasBatteryLevel: boolean;
  }[],
  recipients: { email: string; emailConfirmed: boolean }[],
) => {
  const sendPromises = [];
  const confirmedEmailUsers = recipients
    .filter(({ emailConfirmed }) => emailConfirmed)
    .map(({ email }) => email);
  const unconfirmedEmailUsers = recipients
    .filter(({ emailConfirmed }) => !emailConfirmed)
    .map(({ email }) => email);

  const common = commonInterpolants();
  const emailSettingsUrl = `${common.cacophonyBrowseUrl}/${urlNormaliseName(
    groupName,
  )}/my-settings`;
  let confirmedEmailTemplate;
  let unconfirmedEmailTemplate;
  if (confirmedEmailUsers.length !== 0) {
    confirmedEmailTemplate = await createEmailWithTemplate(
      "stopped-devices-report.html",
      {
        emailSettingsUrl,
        confirmedEmailUsers: true,
        unconfirmedEmailUsers: false,
        groupName,
        stoppedDevicesList,
        ...common,
      },
    );
  }
  if (unconfirmedEmailUsers.length !== 0) {
    unconfirmedEmailTemplate = await createEmailWithTemplate(
      "stopped-devices-report.html",
      {
        emailSettingsUrl,
        confirmedEmailUsers: false,
        unconfirmedEmailUsers: true,
        groupName,
        stoppedDevicesList,
        ...common,
      },
    );
  }
  let sentAdminCopy = false;
  const attachments = await commonAttachments();
  for (const recipient of confirmedEmailUsers) {
    sendPromises.push(
      sendEmail(
        confirmedEmailTemplate.html,
        confirmedEmailTemplate.text,
        recipient,
        `💔 Possible stopped or offline device${
          stoppedDevicesList.length > 1 ? "s" : ""
        } in '${groupName}'`,
        attachments,
        !sentAdminCopy ? config.server.adminEmails : [], // Just bcc admin for the first email in a group.
      ),
    );
    sentAdminCopy = true;
  }
  // TODO: When we've completely switched to browse-next, remove this
  for (const recipient of unconfirmedEmailUsers) {
    sendPromises.push(
      sendEmail(
        unconfirmedEmailTemplate.html,
        unconfirmedEmailTemplate.text,
        recipient,
        `💔 Possible stopped or offline device${
          stoppedDevicesList.length > 1 ? "s" : ""
        } in '${groupName}'`,
        attachments,
        !sentAdminCopy ? config.server.adminEmails : [], // Just bcc admin for the first email in a group.
      ),
    );
    sentAdminCopy = true;
  }
  return (await Promise.allSettled(sendPromises)).map(
    (p) => p.status === "fulfilled",
  );
};

export const sendAnimalAlertEmail = async (
  groupName: string,
  deviceName: string,
  stationName: string,
  stationId: StationId,
  recordingDateTime: Date,
  classification: string,
  matchedClassification: string,
  recordingId: number,
  trackId: number,
  userEmailAddress: string,
  deviceTimezone: string | null,
  thumbnail?: Buffer,
) => {
  const common = commonInterpolants();
  const projectRoot = `${common.cacophonyBrowseUrl}/${urlNormaliseName(
    groupName,
  )}`;
  const emailSettingsUrl = `${projectRoot}/my-settings`;
  const targetTag =
    classification.charAt(0).toUpperCase() + classification.slice(1);
  const matchedTag =
    matchedClassification.charAt(0).toUpperCase() +
    matchedClassification.slice(1);
  const stationUrl = stationId
    ? `${projectRoot}/activity?display-mode=visits&recording-mode=cameras&locations=${stationId}&from=any&tag-mode=any`
    : "";
  const recordingUrl = `${projectRoot}/thermal/recording/${recordingId}/tracks/${trackId}`;
  const recordingTime = recordingDateTime.toLocaleDateString("en-NZ", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    weekday: "short",
    hour12: true,
    timeZone: deviceTimezone || "Pacific/Auckland",
  });
  const { text, html } = await createEmailWithTemplate("animal-alert.html", {
    targetTag,
    matchedTag,
    emailSettingsUrl,
    groupName,
    deviceName,
    recordingUrl,
    recordingTime,
    stationUrl,
    stationName,
    ...common,
  });
  const thumb: EmailImageAttachment[] = thumbnail
    ? [
        {
          buffer: thumbnail,
          mimeType: "image/png",
          cid: "thumbnail",
        },
      ]
    : [];
  return await sendEmail(
    html,
    text,
    userEmailAddress,
    `🎯 ${targetTag} alert at '${stationName}'`,
    [...(await commonAttachments()), ...thumb],
  );
};

export const sendTrapActionRequestEmail = async (
  groupName: string,
  deviceName: string,
  stationName: string,
  stationId: StationId,
  recordingDateTime: Date,
  classification: string,
  actionId: string,
  userEmailAddress: string,
  deviceTimezone: string | null,
  thumbnail?: Buffer,
) => {
  const common = commonInterpolants();
  const projectRoot = `${common.cacophonyBrowseUrl}/${urlNormaliseName(
    groupName,
  )}`;
  const emailSettingsUrl = `${projectRoot}/my-settings`;
  const targetTag =
    classification.charAt(0).toUpperCase() + classification.slice(1);
  const stationUrl = stationId
    ? `${projectRoot}/activity?display-mode=visits&recording-mode=cameras&locations=${stationId}&from=any&tag-mode=any`
    : "";
  const actionUrl = `${projectRoot}/traps/${actionId}`;
  // TODO: use device locale?
  const recordingTime = recordingDateTime.toLocaleDateString("en-NZ", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    weekday: "short",
    hour12: true,
    timeZone: deviceTimezone || "Pacific/Auckland",
  });
  const { text, html } = await createEmailWithTemplate(
    "trap-action-request.html",
    {
      targetTag,
      emailSettingsUrl,
      groupName,
      deviceName,
      actionUrl,
      recordingTime,
      stationUrl,
      stationName,
      ...common,
    },
  );
  // NOTE: At some stage in the future there may be a thumbnail provided from the device when it
  //  creates a trap user action request.
  const thumb: EmailImageAttachment[] = thumbnail
    ? [
        {
          buffer: thumbnail,
          mimeType: "image/png",
          cid: "thumbnail",
        },
      ]
    : [];
  return await sendEmail(
    html,
    text,
    userEmailAddress,
    `🪤 Trap activated for ${targetTag} at ${deviceName}: action required`,
    [...(await commonAttachments()), ...thumb],
  );
};

export const TRAP_EVENT_TYPES = ["trapTriggered"];
export type TrapEventType = (typeof TRAP_EVENT_TYPES)[number];

const trapEventSummaries: Record<
  TrapEventType,
  { subject: (deviceName: string) => string; heading: string; body: string }
> = {
  trapTriggered: {
    subject: (deviceName) => `🪤 Trap triggered at ${deviceName}`,
    heading: "Trap triggered",
    body: "reported that its trap was <strong>triggered</strong>",
  },
};

export const sendTrapEventEmail = async (
  eventType: TrapEventType,
  groupName: string,
  deviceName: string,
  stationId: StationId | undefined,
  eventDateTimes: Date[],
  reason: string | undefined,
  userEmailAddresses: string[],
  deviceTimezone: string | null,
) => {
  const common = commonInterpolants();
  const projectRoot = `${common.cacophonyBrowseUrl}/${urlNormaliseName(
    groupName,
  )}`;
  const emailSettingsUrl = `${projectRoot}/my-settings`;
  const summary = trapEventSummaries[eventType];
  const visitsActivityUrl = `${projectRoot}/activity?display-mode=visits&recording-mode=cameras&locations=${
    stationId || "any"
  }&from=24-hours-ago&tag-mode=any`;
  const eventTimes = eventDateTimes.map((eventDateTime) =>
    eventDateTime.toLocaleDateString("en-NZ", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      weekday: "short",
      hour12: true,
      timeZone: deviceTimezone || "Pacific/Auckland",
    }),
  );
  const { text, html } = await createEmailWithTemplate(
    "trap-event-notification.html",
    {
      heading: summary.heading,
      eventDescription: summary.body,
      emailSettingsUrl,
      visitsActivityUrl,
      groupName,
      deviceName,
      eventTimes,
      // Templates are compiled with `noEscape`, and the reason is device-supplied text.
      reason: reason && Handlebars.escapeExpression(reason),
      ...common,
    },
  );
  // Recipients go in bcc so that they can't see each other's addresses.
  return await sendEmail(
    html,
    text,
    "",
    summary.subject(deviceName),
    await commonAttachments(),
    userEmailAddresses,
  );
};

export const sendPasswordResetEmail = async (
  resetPasswordToken: string,
  userEmailAddress: string,
) => {
  const common = commonInterpolants();
  const accountEmailAddress = userEmailAddress;
  const passwordResetUrl = `${
    common.cacophonyBrowseUrl
  }/reset-password/${resetPasswordToken.replace(/\./g, ":")}`;
  const { text, html } = await createEmailWithTemplate("reset-password.html", {
    accountEmailAddress,
    passwordResetUrl,
    ...common,
  });
  return await sendEmail(
    html,
    text,
    userEmailAddress,
    "Reset your Cacophony Monitoring password",
    await commonAttachments(),
  );
};

export const sendPlatformUsageEmail = async (
  recipientEmailAddress: string,
  weekEnding: Date,
  platformUsageStats: string,
  imageAttachments: EmailImageAttachment[] = [],
) => {
  const common = commonInterpolants();
  const getMonthName = (num: number) => {
    switch (num) {
      case 1:
        return "Jan";
      case 2:
        return "Feb";
      case 3:
        return "Mar";
      case 4:
        return "Apr";
      case 5:
        return "May";
      case 6:
        return "Jun";
      case 7:
        return "Jul";
      case 8:
        return "Aug";
      case 9:
        return "Sep";
      case 10:
        return "Oct";
      case 11:
        return "Nov";
      case 12:
        return "Dec";
    }
  };

  const weekEndingDate = `${getMonthName(
    weekEnding.getMonth() + 1,
  )}&nbsp;${weekEnding.getDate()},&nbsp;${weekEnding.getFullYear()}`;
  const { text, html } = await createEmailWithTemplate(
    "platform-usage-report.html",
    {
      platformUsageStats,
      weekEndingDate,
      ...common,
    },
  );
  return await sendEmail(
    html,
    text,
    recipientEmailAddress,
    "📈 Cacophony Monitoring Platform usage report",
    [...(await commonAttachments()), ...imageAttachments],
  );
};

export const sendDailyServiceErrorsEmail = async (
  recipientEmailAddress: string,
  from: Date,
  until: Date,
  serviceErrors: Record<string, GroupedServiceErrors[]>,
  devicesFailingSaltUpdate: Record<string, { id: DeviceId; name: string }[]>,
  otherEvents: SeverityEventSummary[] = [],
  imageAttachments: EmailImageAttachment[] = [],
) => {
  const common = commonInterpolants();
  const dateFormat = new Intl.DateTimeFormat("en-NZ", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    weekday: "short",
    hour12: true,
  });
  const fromDate = dateFormat.format(from);
  const untilDate = dateFormat.format(until);
  const errors = [];
  // NOTE: A bit of data munging here to accommodate limitations with how mustache can iterate over collections.
  for (const [unit, unitErrors] of Object.entries(serviceErrors)) {
    const unitErrorsByVersion = [];
    for (const err of unitErrors) {
      unitErrorsByVersion.push({
        unit: err.unit,
        errors: Object.entries(err.errors)
          .map(([version, errors]) => ({
            unit: err.unit,
            version,
            errors: errors
              .map((e) => ({
                from: dateFormat.format(e.from),
                until: dateFormat.format(e.until),
                devices: e.devices,
                count: `${e.count} instance${e.count !== 1 ? "s" : ""}`,
                c: e.count,
                logging: e.log.map(({ line, level }, index) => {
                  let l = "";
                  if (level === "info" && index !== e.log.length - 1) {
                    l = "color: #01b601 !important";
                  } else if (level === "warn") {
                    l = "color: orange !important";
                  } else {
                    l = "color: red !important; font-weight: bold;";
                  }
                  return {
                    line,
                    level: l,
                  };
                }),
              }))
              .sort((a, b) => b.c - a.c),
          }))
          .sort(
            (a, b) =>
              b.errors.reduce((acc, item) => item.c + acc, 0) -
              a.errors.reduce((acc, item) => item.c + acc, 0),
          ),
      });
    }
    unitErrorsByVersion.sort((a, b) => {
      return a.errors.length - b.errors.length;
    });
    errors.push({
      unit,
      unitErrorsByVersion,
    });
  }
  const failingDevices = [];
  for (const [unit, devices] of Object.entries(devicesFailingSaltUpdate)) {
    failingDevices.push({
      unit,
      devices,
    });
  }
  const { text, html } = await createEmailWithTemplate(
    "service-errors-report.html",
    {
      serviceErrors: errors,
      failingDevices,
      otherEvents: otherEvents.map((e) => ({
        type: e.type,
        isError: e.severity === "error",
        severity: e.severity,
        devices: e.devices,
        count: `${e.count} instance${e.count !== 1 ? "s" : ""}`,
        from: dateFormat.format(e.from),
        until: dateFormat.format(e.until),
        sample: e.sample,
      })),
      fromDate,
      untilDate,
      ...common,
    },
  );
  return await sendEmail(
    html,
    text,
    recipientEmailAddress,
    "🧨💥 Service Errors in the last 24 hours",
    [...(await commonAttachments()), ...imageAttachments],
  );
};

interface SpeciesListItem {
  species: string;
  speciesDisplayName: string;
  count: number;
  hasIcon?: boolean;
  iconColor?: string;
}

export const sendProjectActivityDigestEmail = async (
  frequency: "Daily" | "Weekly",
  projectName: string,
  recipients: {
    email: string;
    userName: string;
    audioReport: boolean;
    visitsReport: boolean;
    batteryReport: boolean;
  }[],
  thermalVisits: SpeciesListItem[],
  birdDetections: SpeciesListItem[],
  batteryReportsList: {
    deviceName: string;
    batteryLevel: number;
    recordedAgo: string;
    stopped: boolean;
  }[],
) => {
  const common = commonInterpolants();
  const projectRoot = `${common.cacophonyBrowseUrl}/${urlNormaliseName(
    projectName,
  )}`;
  const emailFrequency = frequency.toLowerCase();
  const emailSettingsUrl = `${projectRoot}/my-settings`;
  const timespan = frequency === "Weekly" ? "1-week-ago" : "24-hours-ago";
  const frequencyIsDaily = frequency === "Daily";
  const frequencyIsWeekly = frequency === "Weekly";
  const thermalActivityUrl = `${projectRoot}/activity?display-mode=visits&recording-mode=cameras&locations=any&from=${timespan}&tag-mode=any`;
  const audioActivityUrl = `${projectRoot}/activity?display-mode=recordings&recording-mode=audio&locations=any&from=${timespan}&tag-mode=any`;
  const imageAttachments = [...(await commonAttachments())];
  const iconColors = {
    red: "#f6e3e3",
    orange: "#f6eae1",
    yellow: "#f9f1e0",
    grey: "#f3f3f3",
  };
  for (const species of thermalVisits) {
    // ...birdDetections (removed, only thermal detections have images right now)
    let iconExists = await embedImage(
      species.species,
      imageAttachments,
      `classification-icons/${species.species}.svg`,
      false,
    );
    if (!iconExists) {
      // Fallback to path parent icons.
      const classificationPath = (
        (flatClassifications[species.species] &&
          flatClassifications[species.species].path) ||
        ""
      ).split(".");
      while (classificationPath.length !== 0) {
        const pathPart = classificationPath.pop();
        iconExists = await embedImage(
          species.species,
          imageAttachments,
          `classification-icons/${pathPart}.svg`,
          false,
        );
        if (iconExists) {
          break;
        }
      }
    }
    species.hasIcon = iconExists !== false;
    if (species.species === "mustelid") {
      species.iconColor = iconColors.red;
    } else if (["possum", "cat"].includes(species.species)) {
      species.iconColor = iconColors.orange;
    } else if (
      ["rodent", "hedgehog", "mouse", "rat"].includes(species.species)
    ) {
      species.iconColor = iconColors.yellow;
    } else {
      species.iconColor = iconColors.grey;
    }
  }
  // Because we have two columns, we need to split our array into two
  const visits = [...thermalVisits].sort((a, b) => b.count - a.count);
  const visitsInfoCol1 = [];
  const visitsInfoCol2 = [];
  while (visits.length !== 0) {
    const a = visits.shift();
    if (a) {
      visitsInfoCol1.push(a);
    }
    const b = visits.shift();
    if (b) {
      visitsInfoCol2.push(b);
    }
  }
  const birdDetectionsB = [...birdDetections];
  const birdDetectionOne = birdDetectionsB.shift();
  const birdDetectionTwo = birdDetectionsB.shift();
  const birdDetectionThree = birdDetectionsB.shift();

  let topThreeTableItemWidth = "100%";
  const length = [
    birdDetectionOne,
    birdDetectionTwo,
    birdDetectionThree,
  ].filter((item) => !!item).length;
  if (length === 3) {
    topThreeTableItemWidth = "33%";
  } else if (length === 2) {
    topThreeTableItemWidth = "50%";
  } else if (length === 1) {
    topThreeTableItemWidth = "100%";
  }

  const recipientPromises = [];
  for (const recipient of recipients) {
    // Each recipient may get a slightly different report, depending on their notification prefs.

    // Think about how we should handle the case where there was no activity for a section last
    //  week, and there's still no activity this week.  Do we still send the report?

    const { text, html } = await createEmailWithTemplate(
      "project-activity-digest.html",
      {
        emailSettingsUrl,
        projectName,
        emailFrequency,
        visitsInfoCol1,
        visitsInfoCol2,
        hasVisitsInPeriod: thermalVisits.length !== 0,
        hasNoVisitsInPeriod: thermalVisits.length === 0,
        hasNoBirdDetectionsInPeriod: birdDetections.length === 0,
        hasBirdDetectionsInPeriod: birdDetections.length !== 0,
        hasExtendedBirdDetections: birdDetectionsB.length > 0,
        birdDetectionOne: birdDetectionOne ? [birdDetectionOne] : [],
        birdDetectionTwo: birdDetectionTwo ? [birdDetectionTwo] : [],
        birdDetectionThree: birdDetectionThree ? [birdDetectionThree] : [],
        extendedBirdDetections: birdDetectionsB,
        topThreeTableItemWidth,
        thermalActivityUrl,
        audioActivityUrl,
        frequencyIsDaily,
        frequencyIsWeekly,
        hasAudioReport: recipient.audioReport,
        hasBatteryReport: recipient.batteryReport,
        hasBatteryReadings: batteryReportsList.length !== 0,
        hasNoBatteryReadings: batteryReportsList.length === 0,
        hasVisitsReport: recipient.visitsReport,
        batteryReport: batteryReportsList,
        ...common,
      },
    );

    recipientPromises.push(
      sendEmail(
        html,
        text,
        `${recipient.userName} <${recipient.email}>`,
        `📊 ${frequency} activity report for '${projectName}'`,
        imageAttachments,
      ),
    );
  }
  return (await Promise.allSettled(recipientPromises)).every(
    (success) => success.status === "fulfilled",
  );
};
