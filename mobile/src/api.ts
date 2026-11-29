import * as SecureStore from 'expo-secure-store';
const KEY = 'voltgo.accessToken';
const PUSH_KEY = 'voltgo.expoPushToken';
const API_BASE_KEY = 'voltgo.apiBaseUrl';
const DEFAULT_BASE = (process.env.EXPO_PUBLIC_API_URL || 'https://recant-factsheet-fragility.ngrok-free.dev/api').replace(/\/+$/, '');
let activeBase: string | null = null;

export function normalizeApiBaseUrl(value: string): string {
  const candidate = value.trim().replace(/\/+$/, '');
  const match = /^(https?):\/\/([^/?#]+)(?:\/([^?#]*))?$/i.exec(candidate);
  if (!match) throw new Error('Địa chỉ API cần có dạng https://ten-mien/api hoặc http://192.168.x.x:3000/api.');
  const protocol = match[1].toLowerCase();
  const authority = match[2];
  if (authority.includes('@')) throw new Error('Không đưa tên đăng nhập hoặc mật khẩu vào địa chỉ API.');
  if ((match[3] || '') !== 'api') throw new Error('Địa chỉ API phải kết thúc bằng /api.');
  const hostname = authority.startsWith('[') ? authority.slice(1, authority.indexOf(']')) : authority.split(':')[0].toLowerCase();
  const localHost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '10.0.2.2' ||
    hostname === '::1' || hostname.endsWith('.local') || hostname.startsWith('10.') ||
    hostname.startsWith('192.168.') || /^172\.(1[6-9]|2[0-9]|3[01])\./.test(hostname);
  if (protocol === 'http' && !localHost) throw new Error('Máy chủ ngoài mạng nội bộ phải dùng HTTPS để bảo vệ phiên đăng nhập.');
  return candidate;
}

export const session = {
  get: () => SecureStore.getItemAsync(KEY),
  save: (token: string) => SecureStore.setItemAsync(KEY, token),
  clear: () => SecureStore.deleteItemAsync(KEY),
  getPushToken: () => SecureStore.getItemAsync(PUSH_KEY),
  savePushToken: (token: string) => SecureStore.setItemAsync(PUSH_KEY, token),
  clearPushToken: () => SecureStore.deleteItemAsync(PUSH_KEY),
  getApiBaseUrl: async () => {
    const saved = await SecureStore.getItemAsync(API_BASE_KEY);
    activeBase = normalizeApiBaseUrl(saved || DEFAULT_BASE);
    return activeBase;
  },
  saveApiBaseUrl: async (value: string) => {
    const normalized = normalizeApiBaseUrl(value);
    await SecureStore.setItemAsync(API_BASE_KEY, normalized);
    activeBase = normalized;
    return normalized;
  },
};

export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export async function api<T>(path: string, token?: string, body?: object, method?: HttpMethod): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  const verb = method || (body ? 'POST' : 'GET');
  const base = activeBase || DEFAULT_BASE;
  try {
    const response = await fetch(base + path, {
      method: verb,
      headers: { Accept: 'application/json', ...(/\.ngrok-free\.(?:dev|app)\/api$/i.test(base) ? {'ngrok-skip-browser-warning':'true'} : {}), ...(body ? {'Content-Type':'application/json'} : {}), ...(token ? {Authorization:'Bearer '+token} : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new ApiError(Array.isArray(data?.message) ? data.message.join(', ') : data?.message || 'Yêu cầu thất bại ('+response.status+')', response.status);
    return data as T;
  } catch (error) { if (error instanceof ApiError) throw error; throw new Error('Không thể kết nối máy chủ. Kiểm tra mạng và địa chỉ API.'); }
  finally { clearTimeout(timer); }
}

export function list<T>(data: T[] | {items:T[]} | null | undefined): T[] {
  return Array.isArray(data) ? data : data?.items ?? [];
}
