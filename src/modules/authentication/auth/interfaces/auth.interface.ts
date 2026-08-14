// ข้อมูล origin ของ request (แนบเข้า session / audit log)
export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

// การตั้งค่า account lockout (auth.lockout ใน config)
export interface LockoutConfig {
  maxAttempts: number;
  durationSec: number;
}
