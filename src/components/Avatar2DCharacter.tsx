import React, { useId } from 'react';
import { getActiveAccessories, normalizeAvatarConfig } from './three/Avatar3DBuilder';
import type { AvatarConfig } from '../types/couplegram';

interface Avatar2DCharacterProps {
  config?: Partial<AvatarConfig> | null;
  variant?: 'full' | 'bust' | 'hair_thumb' | 'outfit_thumb';
  className?: string;
}

function shadeHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = parseInt(clean, 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 0xff) + amount));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 0xff) + amount));
  const b = Math.max(0, Math.min(255, (num & 0xff) + amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export const Avatar2DCharacter: React.FC<Avatar2DCharacterProps> = ({
  config,
  variant = 'full',
  className = 'w-full h-full',
}) => {
  const rawId = useId().replace(/:/g, '');
  const norm = normalizeAvatarConfig(config);
  const acc = getActiveAccessories(norm);

  const pres = norm.baseModel || 'neutral';
  const body = norm.bodyType || 'average';
  const skin = norm.skinTone;
  const skinShadow = shadeHex(skin, -22);
  const hair = norm.hairColor;
  const hairDark = shadeHex(hair, -18);
  const hairLight = shadeHex(hair, 22);
  const outfit = norm.outfitColor;
  const outfitDark = shadeHex(outfit, -26);
  const metal = norm.accessoryColor || '#e9c46a';

  // Body / shoulder proportions driven by presentation + bodyType
  let shoulderHalf = pres === 'male' ? 46 : pres === 'female' ? 35 : 40;
  let waistHalf = pres === 'male' ? 36 : pres === 'female' ? 27 : 31;
  let hipHalf = pres === 'male' ? 37 : pres === 'female' ? 38 : 35;

  if (body === 'slim') {
    shoulderHalf *= 0.88;
    waistHalf *= 0.84;
    hipHalf *= 0.88;
  } else if (body === 'athletic') {
    shoulderHalf *= 1.12;
    waistHalf *= 0.92;
    hipHalf *= 0.96;
  } else if (body === 'broad') {
    shoulderHalf *= 1.18;
    waistHalf *= 1.14;
    hipHalf *= 1.08;
  } else if (body === 'curvy') {
    shoulderHalf *= 0.96;
    waistHalf *= 0.84;
    hipHalf *= 1.16;
  } else if (body === 'petite') {
    shoulderHalf *= 0.86;
    waistHalf *= 0.88;
    hipHalf *= 0.9;
  }

  const hScale = norm.heightScale || 1.0;
  const heightShiftY = (1.0 - hScale) * 28;
  const neckW = pres === 'male' ? 18 : pres === 'female' ? 13 : 15;

  // Face silhouette path around center (100, 74)
  const facePath = (() => {
    const fs = norm.faceShape || 'oval';
    if (fs === 'round') {
      return 'M67 72 C67 45 133 45 133 72 C133 99 120 112 100 112 C80 112 67 99 67 72 Z';
    }
    if (fs === 'square') {
      return 'M68 70 C68 46 132 46 132 70 L130 96 C128 107 116 112 100 112 C84 112 72 107 70 96 Z';
    }
    if (fs === 'heart') {
      return 'M67 68 C67 45 133 45 133 68 C133 88 115 109 100 113 C85 109 67 88 67 68 Z';
    }
    if (fs === 'soft') {
      return 'M68 71 C68 46 132 46 132 71 C132 95 117 111 100 111 C83 111 68 95 68 71 Z';
    }
    // oval (with subtle male jaw definition vs female soft chin)
    return pres === 'male'
      ? 'M68 70 C68 45 132 45 132 70 C131 94 119 111 100 112 C81 111 69 94 68 70 Z'
      : 'M69 71 C69 46 131 46 131 71 C130 94 116 111 100 112 C84 111 70 94 69 71 Z';
  })();

  const viewBox =
    variant === 'hair_thumb'
      ? '42 16 116 116'
      : variant === 'outfit_thumb'
        ? '34 110 132 106'
        : variant === 'bust'
          ? '36 18 128 128'
          : '0 0 200 230';

  const cx = 100;
  const shoulderY = 128;
  const waistY = 175;
  const bottomY = 228;

  const renderBackHair = () => {
    const hs = norm.hairStyle;
    if (hs === 'long' || hs === 'straight') {
      return (
        <g>
          <path
            d="M62 66 C58 102 58 148 66 164 L134 164 C142 148 142 102 138 66 C134 36 66 36 62 66 Z"
            fill={hairDark}
          />
          <path d="M68 85 L68 158 M132 85 L132 158" stroke={hairLight} strokeWidth="2.2" opacity="0.3" />
        </g>
      );
    }
    if (hs === 'wavy') {
      return (
        <path
          d="M62 68 C53 92 64 114 57 136 C54 150 64 160 72 164 L128 164 C136 160 146 150 143 136 C136 114 147 92 138 68 C132 36 68 36 62 68 Z"
          fill={hairDark}
        />
      );
    }
    if (hs === 'layered') {
      return (
        <path
          d="M60 68 C54 96 58 124 66 146 L76 152 L124 152 L134 146 C142 124 146 96 140 68 C134 34 66 34 60 68 Z"
          fill={hairDark}
        />
      );
    }
    if (hs === 'bob' || hs === 'medium') {
      return (
        <path
          d="M61 68 C56 96 60 116 70 122 L130 122 C140 116 144 96 139 68 C134 36 66 36 61 68 Z"
          fill={hairDark}
        />
      );
    }
    if (hs === 'curly') {
      return (
        <g fill={hairDark}>
          <circle cx="63" cy="64" r="14" />
          <circle cx="137" cy="64" r="14" />
          <circle cx="59" cy="84" r="13" />
          <circle cx="141" cy="84" r="13" />
          <circle cx="65" cy="102" r="12" />
          <circle cx="135" cy="102" r="12" />
          <circle cx="76" cy="42" r="15" />
          <circle cx="124" cy="42" r="15" />
          <circle cx="100" cy="36" r="17" />
        </g>
      );
    }
    if (hs === 'ponytail') {
      return (
        <g>
          <path
            d="M122 48 C152 46 156 98 142 138 C133 128 129 94 122 66 Z"
            fill={hairDark}
          />
          <circle cx="122" cy="49" r="5" fill={outfit} />
        </g>
      );
    }
    if (hs === 'bun') {
      return (
        <g>
          <circle cx="100" cy="29" r="15" fill={hairDark} />
          <path d="M88 30 Q100 22 112 30" fill="none" stroke={hairLight} strokeWidth="2" opacity="0.45" />
        </g>
      );
    }
    if (hs === 'braids') {
      return (
        <g fill={hairDark}>
          {[-1, 1].map((side) => {
            const bx = side === -1 ? 66 : 134;
            return (
              <g key={side}>
                <circle cx={bx} cy="86" r="7" />
                <circle cx={bx - side * 1.5} cy="99" r="6.5" />
                <circle cx={bx} cy="112" r="6" />
                <circle cx={bx - side * 1.5} cy="125" r="5.5" />
                <circle cx={bx} cy="138" r="5" />
                <rect x={bx - 4} y="143" width="8" height="3" rx="1.5" fill={outfit} />
              </g>
            );
          })}
        </g>
      );
    }
    return null;
  };

  const renderFrontHair = () => {
    const hs = norm.hairStyle;
    if (hs === 'short') {
      return (
        <g fill={hair}>
          <path d="M66 64 C66 36 134 36 134 64 C124 49 76 49 66 64 Z" />
          <path d="M74 48 Q100 35 126 48 Q112 43 96 47 Q82 44 74 48 Z" fill={hairLight} opacity="0.35" />
        </g>
      );
    }
    if (hs === 'side_part') {
      return (
        <g fill={hair}>
          {/* Voluminous lifted Boy tousled side-part hair matching reference */}
          <path d="M65 67 C63 34 94 25 114 31 C130 35 137 48 135 66 C128 54 118 46 105 49 C96 51 87 46 77 53 C72 57 68 61 65 67 Z" />
          <path d="M72 47 C84 33 114 32 127 46 C113 42 94 42 78 49 Z" fill={hairLight} opacity="0.35" />
          <path d="M84 48 Q95 57 104 49 Q114 57 122 50" fill="none" stroke={hairDark} strokeWidth="2.2" opacity="0.55" />
        </g>
      );
    }
    if (hs === 'fade') {
      return (
        <g>
          <path d="M68 62 C68 42 132 42 132 62 C125 54 75 54 68 62 Z" fill={hairDark} opacity="0.55" />
          <path d="M75 51 C75 31 125 31 125 51 C116 45 84 45 75 51 Z" fill={hair} />
        </g>
      );
    }
    if (hs === 'spiky') {
      return (
        <path
          d="M66 64 L71 42 L81 48 L91 29 L101 44 L112 29 L121 47 L131 41 L134 64 C122 51 78 51 66 64 Z"
          fill={hair}
        />
      );
    }
    if (hs === 'messy') {
      return (
        <g fill={hair}>
          <path d="M65 66 C65 34 135 34 135 66 C126 53 116 58 106 50 C96 58 84 51 74 59 Z" />
          <path d="M75 53 L83 62 L92 52 L102 63 L113 51 L122 61 L129 53" fill={hair} />
        </g>
      );
    }
    if (hs === 'undercut') {
      return (
        <g>
          <path d="M68 64 C68 46 132 46 132 64 L126 55 L74 55 Z" fill={hairDark} opacity="0.45" />
          <path d="M74 55 C74 30 128 28 128 53 C114 44 88 45 74 55 Z" fill={hair} />
        </g>
      );
    }
    if (hs === 'curly') {
      return (
        <g fill={hair}>
          <circle cx="77" cy="48" r="11" />
          <circle cx="92" cy="43" r="12" />
          <circle cx="109" cy="43" r="12" />
          <circle cx="123" cy="48" r="11" />
        </g>
      );
    }
    if (hs === 'bob' || hs === 'straight' || hs === 'long' || hs === 'layered') {
      return (
        <g fill={hair}>
          <path d="M65 68 C65 34 135 34 135 68 C124 49 108 46 100 54 C92 46 76 49 65 68 Z" />
          <path d="M65 65 C65 82 67 96 71 104 C71 86 73 72 76 62 Z" />
          <path d="M135 65 C135 82 133 96 129 104 C129 86 127 72 124 62 Z" />
        </g>
      );
    }
    // wavy, medium, ponytail, bun — rich Girl swept waves
    return (
      <g fill={hair}>
        <path d="M64 67 C64 33 136 33 136 67 C124 47 107 47 100 52 C93 47 76 47 64 67 Z" />
        <path d="M76 44 Q100 37 124 44" fill="none" stroke={hairLight} strokeWidth="2.5" opacity="0.35" />
        <path d="M64 63 C61 80 65 92 70 102 C71 84 72 70 75 61 Z" />
        <path d="M136 63 C139 80 135 92 130 102 C129 84 128 70 125 61 Z" />
      </g>
    );
  };

  const renderOutfit = () => {
    const o = norm.outfit || 'hoodie';
    const torsoPath = `M${cx - shoulderHalf} ${shoulderY + 6} Q${cx} ${shoulderY - 8} ${cx + shoulderHalf} ${shoulderY + 6} L${cx + waistHalf} ${waistY} L${cx + hipHalf} ${bottomY} L${cx - hipHalf} ${bottomY} L${cx - waistHalf} ${waistY} Z`;

    const sleeveColor = o === 'tshirt' || o === 'casual' ? skin : outfit;
    const cuffColor = o === 'tshirt' ? outfit : outfitDark;

    return (
      <g>
        {/* Left & Right Arms */}
        <path
          d={`M${cx - shoulderHalf + 2} ${shoulderY + 6} C${cx - shoulderHalf - 16} ${shoulderY + 26} ${cx - shoulderHalf - 16} ${waistY + 12} ${cx - shoulderHalf - 7} ${waistY + 34} L${cx - shoulderHalf + 9} ${waistY + 32} C${cx - shoulderHalf + 3} ${waistY + 8} ${cx - shoulderHalf + 4} ${shoulderY + 32} ${cx - shoulderHalf + 8} ${shoulderY + 22} Z`}
          fill={sleeveColor}
        />
        <path
          d={`M${cx + shoulderHalf - 2} ${shoulderY + 6} C${cx + shoulderHalf + 16} ${shoulderY + 26} ${cx + shoulderHalf + 16} ${waistY + 12} ${cx + shoulderHalf + 7} ${waistY + 34} L${cx + shoulderHalf - 9} ${waistY + 32} C${cx + shoulderHalf - 3} ${waistY + 8} ${cx + shoulderHalf - 4} ${shoulderY + 32} ${cx + shoulderHalf - 8} ${shoulderY + 22} Z`}
          fill={sleeveColor}
        />

        {/* Short sleeve caps for tshirt */}
        {o === 'tshirt' && (
          <>
            <path d={`M${cx - shoulderHalf + 3} ${shoulderY + 5} L${cx - shoulderHalf - 12} ${shoulderY + 36} L${cx - shoulderHalf + 3} ${shoulderY + 42} Z`} fill={cuffColor} />
            <path d={`M${cx + shoulderHalf - 3} ${shoulderY + 5} L${cx + shoulderHalf + 12} ${shoulderY + 36} L${cx + shoulderHalf - 3} ${shoulderY + 42} Z`} fill={cuffColor} />
          </>
        )}

        {/* Detailed Stylized Human Hands (palm + splayed thumb + fingers, never mittens) */}
        <g fill={skin}>
          <ellipse cx={cx - shoulderHalf - 1} cy={waistY + 35} rx="5.4" ry="5.8" />
          <rect x={cx - shoulderHalf - 5.5} y={waistY + 38} width="2.2" height="7" rx="1.1" />
          <rect x={cx - shoulderHalf - 2.6} y={waistY + 38.5} width="2.2" height="8" rx="1.1" />
          <rect x={cx - shoulderHalf + 0.3} y={waistY + 38} width="2.2" height="7.5" rx="1.1" />
          <rect x={cx - shoulderHalf + 3.1} y={waistY + 37} width="2" height="6" rx="1" />
          <rect x={cx - shoulderHalf + 4.4} y={waistY + 33} width="2.3" height="6" rx="1.1" transform={`rotate(-28 ${cx - shoulderHalf + 4.4} ${waistY + 33})`} />

          <ellipse cx={cx + shoulderHalf + 1} cy={waistY + 35} rx="5.4" ry="5.8" />
          <rect x={cx + shoulderHalf + 3.3} y={waistY + 38} width="2.2" height="7" rx="1.1" />
          <rect x={cx + shoulderHalf + 0.4} y={waistY + 38.5} width="2.2" height="8" rx="1.1" />
          <rect x={cx + shoulderHalf - 2.5} y={waistY + 38} width="2.2" height="7.5" rx="1.1" />
          <rect x={cx + shoulderHalf - 5.1} y={waistY + 37} width="2" height="6" rx="1" />
          <rect x={cx + shoulderHalf - 6.7} y={waistY + 33} width="2.3" height="6" rx="1.1" transform={`rotate(28 ${cx + shoulderHalf - 4.4} ${waistY + 33})`} />
        </g>

        {/* Watch on left wrist */}
        {acc.has('watch') && (
          <g>
            <rect x={cx - shoulderHalf - 9} y={waistY + 24} width="15" height="5.5" rx="2" fill="#181822" />
            <circle cx={cx - shoulderHalf - 1.5} cy={waistY + 26.8} r="3.4" fill={metal} />
          </g>
        )}

        {/* Main Torso */}
        <path d={torsoPath} fill={outfit} />

        {/* Outfit Details */}
        {(o === 'hoodie' || o === 'couple_hoodie') && (
          <g>
            <path
              d={`M${cx - 17} ${shoulderY - 3} Q${cx} ${shoulderY + 9} ${cx + 17} ${shoulderY - 3}`}
              fill="none"
              stroke="#f5f2eb"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <path
              d={`M${cx - 22} ${shoulderY - 2} Q${cx} ${shoulderY + 16} ${cx + 22} ${shoulderY - 2}`}
              fill="none"
              stroke={outfitDark}
              strokeWidth="8"
              strokeLinecap="round"
            />
            <line x1={cx - 8} y1={shoulderY + 11} x2={cx - 8} y2={shoulderY + 32} stroke="#f5f2eb" strokeWidth="2" strokeLinecap="round" />
            <line x1={cx + 8} y1={shoulderY + 11} x2={cx + 8} y2={shoulderY + 32} stroke="#f5f2eb" strokeWidth="2" strokeLinecap="round" />
            <rect x={cx - 22} y={waistY + 4} width="44" height="22" rx="6" fill={outfitDark} opacity="0.7" />
            {(o === 'couple_hoodie' || norm.presetName === 'Boy Cozy' || outfit === '#1d1f28') && (
              <path
                d={`M${cx + 15} ${shoulderY + 25} C${cx + 15} ${shoulderY + 22} ${cx + 20} ${shoulderY + 22} ${cx + 20} ${shoulderY + 25} C${cx + 20} ${shoulderY + 29} ${cx + 15} ${shoulderY + 32} ${cx + 15} ${shoulderY + 32} C${cx + 15} ${shoulderY + 32} ${cx + 10} ${shoulderY + 29} ${cx + 10} ${shoulderY + 25} C${cx + 10} ${shoulderY + 22} ${cx + 15} ${shoulderY + 22} ${cx + 15} ${shoulderY + 25} Z`}
                fill="none"
                stroke="#f5f2eb"
                strokeWidth="1.6"
              />
            )}
          </g>
        )}

        {(o === 'jacket' || o === 'formal' || o === 'couple_date') && (
          <g>
            <polygon points={`${cx - 11},${shoulderY - 2} ${cx + 11},${shoulderY - 2} ${cx + 7},${waistY + 30} ${cx - 7},${waistY + 30}`} fill="#f3eee6" />
            <polygon points={`${cx - 20},${shoulderY} ${cx - 11},${shoulderY - 2} ${cx - 6},${waistY + 12} ${cx - 19},${shoulderY + 38}`} fill={outfitDark} />
            <polygon points={`${cx + 20},${shoulderY} ${cx + 11},${shoulderY - 2} ${cx + 6},${waistY + 12} ${cx + 19},${shoulderY + 38}`} fill={outfitDark} />
            {o === 'formal' && (
              <polygon points={`${cx - 2.5},${shoulderY + 8} ${cx + 2.5},${shoulderY + 8} ${cx + 3},${waistY - 4} ${cx},${waistY + 4} ${cx - 3},${waistY - 4}`} fill="#1a1a24" />
            )}
            {o === 'couple_date' && (
              <circle cx={cx + 14} cy={shoulderY + 26} r="3.5" fill={metal} />
            )}
          </g>
        )}

        {(o === 'shirt' || o === 'casual') && (
          <g>
            <polygon points={`${cx - 15},${shoulderY - 2} ${cx},${shoulderY + 14} ${cx - 6},${shoulderY + 18}`} fill="#f5f2eb" />
            <polygon points={`${cx + 15},${shoulderY - 2} ${cx},${shoulderY + 14} ${cx + 6},${shoulderY + 18}`} fill="#f5f2eb" />
            <line x1={cx} y1={shoulderY + 14} x2={cx} y2={waistY + 25} stroke={outfitDark} strokeWidth="2" opacity="0.65" />
          </g>
        )}

        {o === 'sweater' && (
          <g>
            {pres === 'female' ? (
              <>
                <path
                  d={`M${cx - 25} ${shoulderY + 3} Q${cx} ${shoulderY + 16} ${cx + 25} ${shoulderY + 3} Q${cx} ${shoulderY - 8} ${cx - 25} ${shoulderY + 3} Z`}
                  fill={skin}
                />
                <path d={`M${cx + 14} ${shoulderY - 4} L${cx + 17} ${shoulderY + 9}`} stroke="#f7f4ee" strokeWidth="3.2" strokeLinecap="round" />
                <path
                  d={`M${cx - 27} ${shoulderY + 4} Q${cx} ${shoulderY + 19} ${cx + 27} ${shoulderY + 4}`}
                  fill="none"
                  stroke={outfitDark}
                  strokeWidth="6"
                  strokeLinecap="round"
                  opacity="0.55"
                />
              </>
            ) : (
              <path
                d={`M${cx - 16} ${shoulderY - 2} Q${cx} ${shoulderY + 12} ${cx + 16} ${shoulderY - 2}`}
                fill="none"
                stroke={outfitDark}
                strokeWidth="6"
                strokeLinecap="round"
                opacity="0.7"
              />
            )}
            <rect x={cx - hipHalf} y={bottomY - 8} width={hipHalf * 2} height="8" rx="3" fill={outfitDark} opacity="0.45" />
            <line x1={cx - 14} y1={shoulderY + 22} x2={cx + 14} y2={shoulderY + 22} stroke={outfitDark} strokeWidth="1.5" opacity="0.22" />
            <line x1={cx - 18} y1={shoulderY + 36} x2={cx + 18} y2={shoulderY + 36} stroke={outfitDark} strokeWidth="1.5" opacity="0.22" />
          </g>
        )}

        {o === 'traditional' && (
          <g>
            <path d={`M${cx - 16} ${shoulderY - 2} L${cx - 4} ${bottomY} L${cx - 19} ${bottomY} L${cx - 28} ${shoulderY + 4} Z`} fill={metal} opacity="0.85" />
            <path d={`M${cx - 12} ${shoulderY} Q${cx} ${shoulderY + 18} ${cx + 12} ${shoulderY}`} fill="none" stroke={metal} strokeWidth="3" />
          </g>
        )}

        {/* Necklace */}
        {acc.has('necklace') && (
          <g>
            <path d={`M${cx - 13} ${shoulderY - 3} Q${cx} ${shoulderY + 18} ${cx + 13} ${shoulderY - 3}`} fill="none" stroke={metal} strokeWidth="2.4" />
            <polygon points={`${cx},${shoulderY + 9} ${cx + 3.5},${shoulderY + 14} ${cx},${shoulderY + 19} ${cx - 3.5},${shoulderY + 14}`} fill={metal} />
          </g>
        )}
      </g>
    );
  };

  return (
    <svg viewBox={viewBox} className={className} aria-label="2D Character Preview">
      <defs>
        <radialGradient id={`skin-${rawId}`} cx="42%" cy="32%" r="68%">
          <stop offset="0%" stopColor={skin} />
          <stop offset="100%" stopColor={skinShadow} />
        </radialGradient>
      </defs>

      <g transform={`translate(0, ${variant === 'full' ? heightShiftY : 0})`}>
        {/* Back hair */}
        {variant !== 'outfit_thumb' && renderBackHair()}

        {/* Outfit & Body */}
        {variant !== 'hair_thumb' && renderOutfit()}

        {/* Neck */}
        {variant !== 'outfit_thumb' && (
          <rect
            x={cx - neckW / 2}
            y="102"
            width={neckW}
            height="28"
            rx="7"
            fill={skinShadow}
          />
        )}

        {variant !== 'outfit_thumb' && (
          <g>
            {/* Ears + Earrings */}
            <ellipse cx="67" cy="74" rx="5.5" ry="9" fill={skinShadow} />
            <ellipse cx="133" cy="74" rx="5.5" ry="9" fill={skinShadow} />
            {acc.has('earrings') && (
              <g fill="none" stroke={metal} strokeWidth="2.2">
                <circle cx="66" cy="84" r="4" />
                <circle cx="134" cy="84" r="4" />
              </g>
            )}

            {/* Head */}
            <path d={facePath} fill={`url(#skin-${rawId})`} />

            {/* Facial Details */}
            {norm.faceDetail === 'stubble' && (
              <path d="M71 78 A29 31 0 0 0 129 78 Q100 100 71 78 Z" fill="#1c1820" opacity="0.16" />
            )}
            {norm.faceDetail === 'beard' && (
              <g fill={hairDark} opacity="0.92">
                <path d="M70 76 C70 104 83 114 100 114 C117 114 130 104 130 76 C122 86 112 88 100 88 C88 88 78 86 70 76 Z" />
                <path d="M84 89 Q100 83 116 89 Q100 94 84 89 Z" />
              </g>
            )}
            {(norm.faceDetail === 'blush' || pres === 'female') && (
              <g fill="#ec728c" opacity="0.38">
                <ellipse cx="78" cy="82" rx="7" ry="3.5" />
                <ellipse cx="122" cy="82" rx="7" ry="3.5" />
              </g>
            )}
            {norm.faceDetail === 'freckles' && (
              <g fill="#73402c" opacity="0.55">
                <circle cx="77" cy="80" r="1.2" />
                <circle cx="82" cy="82" r="1.2" />
                <circle cx="79" cy="84" r="1.1" />
                <circle cx="123" cy="80" r="1.2" />
                <circle cx="118" cy="82" r="1.2" />
                <circle cx="121" cy="84" r="1.1" />
              </g>
            )}
            {norm.faceDetail === 'beauty_mark' && (
              <circle cx="117" cy="85" r="1.7" fill="#2d1c19" />
            )}

            {/* Eyebrows */}
            {(() => {
              const bw =
                norm.eyebrowStyle === 'thick'
                  ? 4.2
                  : norm.eyebrowStyle === 'soft'
                    ? 2.2
                    : pres === 'male'
                      ? 3.6
                      : 2.6;
              const arch = norm.eyebrowStyle === 'arched' ? -5 : norm.eyebrowStyle === 'soft' ? -1.5 : -3;
              return (
                <path
                  d={`M77 63 Q85 ${63 + arch} 93 64 M107 64 Q115 ${63 + arch} 123 63`}
                  fill="none"
                  stroke={hairDark}
                  strokeWidth={bw}
                  strokeLinecap="round"
                />
              );
            })()}

            {/* Expressive Almond Eyes with Warm Dark-Brown Irises & Dual Catchlights */}
            {(() => {
              const rx = norm.eyeStyle === 'round' ? 5.4 : 6.1;
              const ry =
                norm.eyeStyle === 'relaxed'
                  ? 3.4
                  : norm.eyeStyle === 'round'
                    ? 5.3
                    : 4.6;
              const irisR = Math.min(rx, ry) * 0.78;
              return (
                <g>
                  {/* Left Eye */}
                  <ellipse cx="85" cy="73" rx={rx} ry={ry} fill="#fcfaf7" />
                  <circle cx="85" cy="73.2" r={irisR} fill="#4a2614" />
                  <circle cx="85" cy="73.2" r={irisR * 0.52} fill="#120b09" />
                  <circle cx="83.3" cy="71.4" r="1.4" fill="#ffffff" />
                  <circle cx="86.6" cy="74.6" r="0.85" fill="#ffffff" opacity="0.8" />

                  {/* Right Eye */}
                  {norm.expression === 'wink' ? (
                    <path d="M110 73 Q115 69 120 73" fill="none" stroke="#1c1412" strokeWidth="2.8" strokeLinecap="round" />
                  ) : (
                    <>
                      <ellipse cx="115" cy="73" rx={rx} ry={ry} fill="#fcfaf7" />
                      <circle cx="115" cy="73.2" r={irisR} fill="#4a2614" />
                      <circle cx="115" cy="73.2" r={irisR * 0.52} fill="#120b09" />
                      <circle cx="113.3" cy="71.4" r="1.4" fill="#ffffff" />
                      <circle cx="116.6" cy="74.6" r="0.85" fill="#ffffff" opacity="0.8" />
                    </>
                  )}

                  {/* Soft Upper Eyelash Framing */}
                  <g fill="none" stroke="#181316" strokeWidth={pres === 'female' ? '2.0' : '1.5'} strokeLinecap="round">
                    <path d="M78 71.2 Q85 67.4 92 71.2" />
                    {norm.expression !== 'wink' && <path d="M108 71.2 Q115 67.4 122 71.2" />}
                  </g>
                </g>
              );
            })()}

            {/* Refined Nose */}
            <path
              d={
                norm.noseStyle === 'button'
                  ? 'M97 82 Q100 85 103 82'
                  : norm.noseStyle === 'defined'
                    ? 'M100 73 L101 82 L97 84'
                    : 'M98 82 Q100 84 102 82'
              }
              fill="none"
              stroke="rgba(75, 40, 28, 0.38)"
              strokeWidth="1.7"
              strokeLinecap="round"
            />

            {/* Soft Natural Lips & Smile */}
            {(() => {
              const lipStroke = pres === 'female' ? '#c85b6d' : '#a85a5c';
              if (norm.expression === 'happy' || norm.mouthStyle === 'grin') {
                return (
                  <path
                    d="M90 92 Q100 101 110 92 Z"
                    fill="#ffffff"
                    stroke={lipStroke}
                    strokeWidth="2.0"
                    strokeLinejoin="round"
                  />
                );
              }
              if (norm.expression === 'chill' || norm.mouthStyle === 'calm') {
                return (
                  <path
                    d="M93 94 Q100 95.5 107 94"
                    fill="none"
                    stroke={lipStroke}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                );
              }
              return (
                <path
                  d={norm.mouthStyle === 'soft' ? 'M93 93 Q100 97.5 107 93' : 'M91 92 Q100 99 109 92'}
                  fill="none"
                  stroke={lipStroke}
                  strokeWidth="2.3"
                  strokeLinecap="round"
                />
              );
            })()}

            {/* Front Hair */}
            {renderFrontHair()}

            {/* Hair Clip */}
            {acc.has('hair_clip') && (
              <rect x="115" y="49" width="11" height="3.5" rx="1.6" fill={metal} transform="rotate(-18 115 49)" />
            )}

            {/* Glasses / Sunglasses */}
            {(acc.has('glasses') || acc.has('sunglasses')) && (
              <g stroke={acc.has('sunglasses') ? '#181822' : metal} strokeWidth="2.3">
                <rect
                  x="75"
                  y="66"
                  width="20"
                  height="14"
                  rx="6"
                  fill={acc.has('sunglasses') ? '#101018' : 'rgba(255,255,255,0.06)'}
                />
                <rect
                  x="105"
                  y="66"
                  width="20"
                  height="14"
                  rx="6"
                  fill={acc.has('sunglasses') ? '#101018' : 'rgba(255,255,255,0.06)'}
                />
                <line x1="95" y1="72" x2="105" y2="72" />
              </g>
            )}

            {/* Headphones */}
            {acc.has('headphones') && (
              <g>
                <path d="M62 72 C62 32 138 32 138 72" fill="none" stroke="#1e1c26" strokeWidth="6" />
                <rect x="55" y="62" width="11" height="24" rx="5" fill={outfit} />
                <rect x="134" y="62" width="11" height="24" rx="5" fill={outfit} />
              </g>
            )}

            {/* Beanie / Cap */}
            {acc.has('beanie') && (
              <g>
                <path d="M65 56 C67 26 133 26 135 56 Z" fill={outfit} />
                <rect x="64" y="51" width="72" height="8" rx="4" fill={outfitDark} />
              </g>
            )}
            {acc.has('cap') && (
              <g>
                <path d="M65 55 C67 28 133 28 135 55 Z" fill="#232638" />
                <path d="M63 54 L144 54 L137 60 L69 60 Z" fill="#161722" />
              </g>
            )}

            {/* Crown */}
            {acc.has('crown') && (
              <polygon points="82,42 87,25 100,35 113,25 118,42" fill={metal} />
            )}
          </g>
        )}
      </g>
    </svg>
  );
};
