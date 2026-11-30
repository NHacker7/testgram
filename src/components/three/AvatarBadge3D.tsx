import React from 'react';
import { Avatar2DCharacter } from '../Avatar2DCharacter';
import { normalizeAvatarConfig } from './Avatar3DBuilder';
import type { AvatarConfig } from '../../types/couplegram';

interface AvatarBadge3DProps {
  config?: AvatarConfig;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
}

export const AvatarBadge3D: React.FC<AvatarBadge3DProps> = ({
  config,
  name,
  size = 'md',
  online,
}) => {
  const norm = normalizeAvatarConfig(config);
  const outfit = norm.outfitColor;

  const dim =
    size === 'xl'
      ? 'w-24 h-24'
      : size === 'lg'
        ? 'w-16 h-16'
        : size === 'md'
          ? 'w-12 h-12'
          : 'w-9 h-9';

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${dim}`}>
      <div
        className="w-full h-full rounded-full overflow-hidden border border-white/15 shadow-lg flex items-center justify-center"
        style={{
          background: `radial-gradient(circle at 35% 28%, ${outfit}55, #12121a 78%)`,
        }}
        aria-label={`${name} avatar`}
      >
        <Avatar2DCharacter config={norm} variant="bust" className="w-full h-full" />
      </div>
      {online !== undefined && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-[#07070b] ${
            online ? 'bg-emerald-400' : 'bg-[#4f4b5c]'
          }`}
          title={online ? 'Online in Our Space' : 'Away'}
        />
      )}
    </div>
  );
};
