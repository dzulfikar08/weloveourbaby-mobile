import { useLocale, type Locale } from '@/i18n';

/**
 * Text of the update banner and the settings block. Kept next to the feature (not in the shared locale files) so the
 * OTA code stays one self-contained folder. Both languages are typed by `UpdateCopy`: a missing key fails the typecheck.
 */
export interface UpdateCopy {
  readyTitle: string;
  readyBody: string;
  restart: string;
  later: string;
  title: string;
  status: Record<'disabled' | 'idle' | 'checking' | 'downloading' | 'ready' | 'error', string>;
  /** `{percent}` */
  downloadingPercent: string;
  runningEmbedded: string;
  runningEmergency: string;
  /** `{id}`, `{date}` */
  runningUpdate: string;
  labelStatus: string;
  labelRunning: string;
  labelChannel: string;
  labelRuntime: string;
  check: string;
  checking: string;
  hint: string;
}

const id: UpdateCopy = {
  readyTitle: 'Pembaruan siap dipasang',
  readyBody: 'Mulai ulang aplikasi untuk memakai versi terbaru.',
  restart: 'Mulai ulang',
  later: 'Nanti',
  title: 'Pembaruan cepat',
  status: {
    disabled: 'Tidak aktif di build ini',
    idle: 'Sudah yang terbaru',
    checking: 'Memeriksa…',
    downloading: 'Mengunduh…',
    ready: 'Siap dipasang, mulai ulang aplikasi',
    error: 'Gagal memeriksa, coba lagi nanti',
  },
  downloadingPercent: 'Mengunduh {percent}%',
  runningEmbedded: 'Bawaan aplikasi',
  runningEmergency: 'Bawaan aplikasi (pembaruan terakhir gagal dijalankan)',
  runningUpdate: 'Pembaruan {id} ({date})',
  labelStatus: 'Status',
  labelRunning: 'Yang berjalan',
  labelChannel: 'Kanal',
  labelRuntime: 'Runtime',
  check: 'Periksa pembaruan',
  checking: 'Memeriksa…',
  hint: 'Perbaikan kecil sampai ke aplikasi lewat internet, tanpa memasang ulang. Diterapkan saat aplikasi dibuka lagi.',
};

const en: UpdateCopy = {
  readyTitle: 'Update ready to install',
  readyBody: 'Restart the app to use the newest version.',
  restart: 'Restart',
  later: 'Later',
  title: 'Quick updates',
  status: {
    disabled: 'Off in this build',
    idle: 'Up to date',
    checking: 'Checking…',
    downloading: 'Downloading…',
    ready: 'Ready, restart the app',
    error: "Couldn't check, try again later",
  },
  downloadingPercent: 'Downloading {percent}%',
  runningEmbedded: 'Built into the app',
  runningEmergency: 'Built into the app (the last update failed to start)',
  runningUpdate: 'Update {id} ({date})',
  labelStatus: 'Status',
  labelRunning: 'Running',
  labelChannel: 'Channel',
  labelRuntime: 'Runtime',
  check: 'Check for updates',
  checking: 'Checking…',
  hint: 'Small fixes reach the app over the internet, with no reinstall. They apply the next time the app opens.',
};

export const UPDATE_COPY: Record<Locale, UpdateCopy> = { id, en };

export function useUpdateCopy(): UpdateCopy {
  return UPDATE_COPY[useLocale()];
}

export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}
