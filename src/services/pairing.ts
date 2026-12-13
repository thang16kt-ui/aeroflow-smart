/**
 * Đọc mã QR dán trên máy. Chấp nhận "AEROFLOW:af-a1b2c3" hoặc chỉ "af-a1b2c3"
 * (mã in dưới QR để gõ tay). Trả về mã máy viết thường, hoặc null nếu không hợp lệ.
 */
export function parsePairingCode(text: string): string | null {
  const id = text.trim().replace(/^aeroflow:/i, '').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]{2,63}$/.test(id) ? id : null;
}

/** Mật khẩu Wi-Fi WPA2 dài 8–63 ký tự; mạng không mật khẩu thì để trống. */
export function isValidWifiPassword(password: string, isOpenNetwork: boolean): boolean {
  if (isOpenNetwork) return true;
  return password.length >= 8 && password.length <= 63;
}

/** Tên máy trong Wi-Fi nhà (khớp với firmware): af-a1b2c3 → aeroflow-a1b2c3.local */
export const mdnsAddress = (id: string) => `aeroflow-${id.split('-').pop() ?? id}.local`;

/**
 * Nếu trang đang mở bằng IP mạng nhà (VD 192.168.1.10), trả về 253 địa chỉ còn lại
 * trong cùng mạng đó để dò tìm máy. Mở bằng localhost hay tên miền thì trả về [].
 */
export function subnetHosts(pageHost: string): string[] {
  const m = pageHost.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return [];
  const a = Number(m[1]);
  const b = Number(m[2]);
  const isPrivate = a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  if (!isPrivate) return [];
  const prefix = `${m[1]}.${m[2]}.${m[3]}.`;
  return Array.from({ length: 254 }, (_, i) => prefix + (i + 1)).filter((ip) => ip !== pageHost);
}
