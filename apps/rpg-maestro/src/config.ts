import * as process from 'node:process';
import { Logger } from '@nestjs/common';

export function checkValidConfig() {
  Logger.log(`Configuration:`);
  let invalidConfErrors: string[] = [];
  invalidConfErrors = [
    ...invalidConfErrors,
    ...check('process.env.DEFAULT_AUDIO_FILE_UPLOADER_API_URL', process.env.DEFAULT_AUDIO_FILE_UPLOADER_API_URL),
  ];
  invalidConfErrors = [
    ...invalidConfErrors,
    ...check('process.env.DEFAULT_FRONTEND_DOMAIN', process.env.DEFAULT_FRONTEND_DOMAIN),
  ];
  invalidConfErrors = [...invalidConfErrors, ...check('process.env.AUTH_ISSUER', process.env.AUTH_ISSUER)];
  invalidConfErrors = [...invalidConfErrors, ...check('process.env.AUTH_JWT_AUDIENCE', process.env.AUTH_JWT_AUDIENCE)];
  invalidConfErrors = [
    ...invalidConfErrors,
    ...checkSecret('process.env.AUDIO_FILE_UPLOADER_SERVICE_TOKEN', process.env.AUDIO_FILE_UPLOADER_SERVICE_TOKEN),
  ];
  logUserEventsConfig();
  if (invalidConfErrors.length > 0) {
    throw Error('Invalid configuration: ' + invalidConfErrors);
  }
}

// optional feature: logged, never blocks startup. The URL is masked since webhook URLs often embed a secret.
function logUserEventsConfig(): void {
  const enabled = (process.env.FEATURE_USER_EVENTS_ENABLED ?? '').trim().toLowerCase() === 'true';
  const url = (process.env.NOTIFY_ADMIN_WEBHOOK_URL ?? '').trim();
  Logger.log(`\tprocess.env.FEATURE_USER_EVENTS_ENABLED: ${enabled}`);
  Logger.log(`\tprocess.env.NOTIFY_ADMIN_WEBHOOK_URL: ${url ? '<set>' : '<empty>'}`);
  if (enabled && !url) {
    Logger.warn('user events are enabled but NOTIFY_ADMIN_WEBHOOK_URL is empty: NotifyAdmin will send nothing');
  }
}

function check(name: string, value: string): string[] {
  Logger.log(`\t${name}: ${value}`);
  if (!value || value.length < 3) {
    return [`valid ${name} required, it was: ${value}`];
  }
  return [];
}

function checkSecret(name: string, value: string): string[] {
  Logger.log(`\t${name}: ${value ? '<set>' : value}`);
  if (!value || value.length < 3) {
    return [`valid ${name} required`];
  }
  return [];
}