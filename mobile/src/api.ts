import * as SecureStore from 'expo-secure-store';
const KEY = 'voltgo.accessToken';
const base = (process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:3000/api').replace(/\/+$/, '');
const PUSH_KEY = 'voltgo.expoPushToken';
export const session = { get: () => SecureStore.getItemAsync(KEY), save: (token: string) => SecureStore.setItemAsync(KEY, token), clear: () => SecureStore.deleteItemAsync(KEY), getPushToken: () => SecureStore.getItemAsync(PUSH_KEY), savePushToken: (token: string) => SecureStore.setItemAsync(PUSH_KEY, token), clearPushToken: () => SecureStore.deleteItemAsync(PUSH_KEY) };
export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';
export async function api<T>(path: string, token?: string, body?: object, method?: HttpMethod): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  const verb = method || (body ? 'POST' : 'GET');
  try {
    const response = await fetch(base + path, { method: verb, headers: { Accept: 'application/json', ...(body ? {'Content-Type':'application/json'} : {}), ...(token ? {Authorization:'Bearer '+token} : {}) }, body: body ? JSON.stringify(body) : undefined, signal: controller.signal });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new ApiError(Array.isArray(data?.message) ? data.message.join(', ') : data?.message || 'Yêu cầu thất bại ('+response.status+')', response.status);
    return data as T;
  } catch (error) { if (error instanceof ApiError) throw error; throw new Error('Không thể kết nối máy chủ. Kiểm tra mạng và địa chỉ API.'); }
  finally { clearTimeout(timer); }
}
export function list<T>(data: T[] | {items:T[]} | null | undefined): T[] { return Array.isArray(data) ? data : data?.items ?? []; }
