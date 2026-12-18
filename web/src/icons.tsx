import type { AlertWhat, HeimdallSound } from "@heimdall/shared";

// Simple line icons drawn for Heimdall. They use currentColor and are hidden from screen
// readers: every icon sits next to the word it stands for.

type IconProps = { className?: string };

function Svg({ children, className }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const DoorbellIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z" />
    <path d="M10 20.5a2 2 0 0 0 4 0" />
    <path d="M12 3v2" />
  </Svg>
);

export const SmokeAlarmIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 21c-3.6 0-6-2.4-6-5.6 0-3.3 2.6-5 3.6-8.4C11.8 8.6 12.6 10.4 12.6 12c1-.5 1.8-1.6 2-3 1.8 1.6 3.4 3.9 3.4 6.4 0 3.2-2.4 5.6-6 5.6Z" />
    <path d="M12 21c-1.4 0-2.4-1-2.4-2.4 0-1.5 1.2-2.3 2.4-3.6 1.2 1.3 2.4 2.1 2.4 3.6 0 1.4-1 2.4-2.4 2.4Z" />
  </Svg>
);

export const BabyIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="13" r="8" />
    <path d="M12 5c0-1.5 1-2.5 2.5-2.5" />
    <path d="M9 12h.01M15 12h.01" strokeWidth="3" />
    <path d="M9.5 16.5c1.4 1 3.6 1 5 0" />
  </Svg>
);

export const CookerIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 11h14v6.5a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 17.5Z" />
    <path d="M3.5 11h17M19 11h3" />
    <path d="M10.5 11V8.5h3V11" />
    <path d="M12 6c0-1.2 1.2-1.2 1.2-2.4M9.5 6.5c0-1 .9-1 .9-2" />
  </Svg>
);

export const EarIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 9a5 5 0 0 1 10 0c0 3-2.5 3.8-3.2 6.2-.5 1.8-1.7 3.8-3.8 3.8A3 3 0 0 1 7 16" />
    <path d="M10 10a2 2 0 0 1 4 0c0 1.2-1 1.6-1.4 2.4" />
  </Svg>
);

export const ReceiverIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="7" y="2.5" width="10" height="19" rx="2" />
    <path d="M11 18.5h2" />
    <path d="M3.5 8.5v7M20.5 8.5v7" />
  </Svg>
);

export const CheckIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Svg>
);

export const MissedIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5M12 16.5h.01" />
  </Svg>
);

/** Heimdall's mark: a watchful eye with sound reaching it. */
export const MarkIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
    <circle cx="12" cy="12" r="2.75" />
  </Svg>
);

const SOUND_ICONS: Record<HeimdallSound, (p: IconProps) => React.JSX.Element> = {
  doorbell: DoorbellIcon,
  smoke_alarm: SmokeAlarmIcon,
  baby_crying: BabyIcon,
  whistle: CookerIcon,
};

/** The icon and colour class for an alert. */
export function soundOf(what: AlertWhat): {
  Icon: (p: IconProps) => React.JSX.Element;
  className: string;
} {
  if (what.kind === "cooker_done") return { Icon: CookerIcon, className: "sound-cooker" };
  return { Icon: SOUND_ICONS[what.sound], className: `sound-${what.sound}` };
}

export function SoundIcon({ sound }: { sound: HeimdallSound }) {
  const Icon = SOUND_ICONS[sound];
  return <Icon />;
}
