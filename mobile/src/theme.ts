// Shared palette for VoltGo. Dark foregrounds on tinted surfaces for readable contrast.
export const colors = {
  background: '#F5F7FA', surface: '#FFFFFF', ink: '#202938', muted: '#626E80',
  border: '#E3E8EF', primary: '#087D58', primarySoft: '#E5F5EC', teal: '#087F83',
  tealSoft: '#E2F4F3', blue: '#2463C4', blueSoft: '#E8F0FF',
  amber: '#9B5A08', amberSoft: '#FFF1D9', purple: '#6D46C0', purpleSoft: '#F0EAFF',
  red: '#C03549', redSoft: '#FDECEF', slate: '#536477', slateSoft: '#EDF1F5',
} as const;
export const tones = {
  green: {fg:colors.primary,bg:colors.primarySoft},
  teal: {fg:colors.teal,bg:colors.tealSoft},
  blue: {fg:colors.blue,bg:colors.blueSoft},
  amber: {fg:colors.amber,bg:colors.amberSoft},
  purple: {fg:colors.purple,bg:colors.purpleSoft},
  red: {fg:colors.red,bg:colors.redSoft},
  slate: {fg:colors.slate,bg:colors.slateSoft},
} as const;
export type Tone = keyof typeof tones;
export function statusTone(status:string):Tone {
  if(['ACTIVE','COMPLETED','REDEEMED','RESOLVED'].includes(status))return 'green';
  if(['PENDING','RESERVED','OPEN','MAINTENANCE','CHARGING'].includes(status))return 'amber';
  if(['CONFIRMED','RENTING','RENTED','IN_PROGRESS'].includes(status))return 'blue';
  if(['CANCELLED','EXPIRED','INACTIVE'].includes(status))return 'red';
  return 'slate';
}
