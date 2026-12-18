import { DiscordSDK } from "@discord/embedded-app-sdk";

export async function connect(clientId) {
  if (!clientId) throw new Error("Activity ID missing");
  const sdk = new DiscordSDK(clientId, { disableConsoleLogOverride: true });
  await Promise.race([
    sdk.ready(),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Discord did not respond")), 8000),
    ),
  ]);
  return {
    code: sdk.customId,
    share: (code, message) =>
      sdk.commands.shareLink({ custom_id: code, message }),
  };
}
