import { invoke } from '@tauri-apps/api/core';
import { AppInfoSchema, type AppInfo } from '@nc/shared';

export async function getAppInfo(): Promise<AppInfo> {
  const result: unknown = await invoke('get_app_info');
  const parsed = AppInfoSchema.safeParse(result);

  if (!parsed.success) {
    throw new Error('Invalid app information returned by the desktop backend');
  }

  return parsed.data;
}
