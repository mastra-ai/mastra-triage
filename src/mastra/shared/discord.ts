import { credential } from '@mastra/connect';
import type { IMastraLogger } from '@mastra/core/logger';
import { Client, GatewayIntentBits } from 'discord.js';

let discordClientPromise: Promise<Client> | null = null;

async function getBotToken() {
  const connectionId = process.env.DISCORD_CONNECTION_ID;
  if (!connectionId) {
    throw new Error('DISCORD_CONNECTION_ID is not set. Run `mastra connect add discord` and set the connection ID.');
  }

  // Connect stores the Discord bot token as the connection's API key.
  const cred = await credential(connectionId);
  if (cred.type !== 'api_key') {
    throw new Error(`Discord connection ${connectionId} returned a ${cred.type} credential, expected a bot token.`);
  }

  return cred.apiKey;
}

async function createDiscordClient() {
  const discordClient = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  });

  const botToken = await getBotToken();
  await discordClient.login(botToken);

  if (!discordClient.isReady()) {
    await new Promise(resolve => discordClient.once('clientReady', resolve));
  }

  return discordClient;
}

export async function getDiscordClient(logger?: IMastraLogger) {
  if (!discordClientPromise) {
    discordClientPromise = createDiscordClient().catch(error => {
      logger?.error('Error connecting to Discord', { error });
      // Let the next caller retry instead of reusing a failed setup.
      discordClientPromise = null;
      throw error;
    });
  }

  return discordClientPromise;
}
