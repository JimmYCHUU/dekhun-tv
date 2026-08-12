import type { ElementType, ReactNode } from 'react';
import Shell from '@/components/layout/Shell';

/**
 * A full-width horizontal band, optionally on a different ground.
 *
 * This is the rhythm device of the front page. A broadcast hour is not a
 * uniform stream — it is segments separated by breaks, and the page reads the
 * same way: paper for the stories, a sunken well for a feature block, and
 * STUDIO — near-black, invariant — wherever the channel itself is speaking.
 *
 * The `studio` ground is the important one. It sets a class that re-maps the
 * semantic colour tokens to the studio ramp and does *not* respond to the
 * theme, because a control room is dark at noon. Anything rendered inside —
 * a headline, a rule, a dateline — reads the same token names and comes out
 * correct without knowing it moved ground.
 *
 * The band's background runs to the viewport edge; its content is inset by the
 * shared gutter. That is what makes a colour change read as a segment of the
 * page rather than as a floating card.
 */
type Ground = 'paper' | 'sunken' | 'inverse' | 'studio';

const GROUND: Record<Ground, string> = {
  paper: '',
  sunken: 'bg-surface-sunken',
  inverse: 'bg-surface-inverse text-content-inverse',
  // `.studio` carries its own background and colour along with the token
  // re-map, so it needs no utility here.
  studio: 'studio',
};

export default function Band({
  as: Tag = 'section',
  ground = 'paper',
  inset = true,
  className = '',
  shellClassName = '',
  children,
  ...rest
}: {
  as?: ElementType;
  ground?: Ground;
  /** Set false when the band's children manage their own horizontal inset. */
  inset?: boolean;
  className?: string;
  shellClassName?: string;
  children: ReactNode;
} & Record<string, unknown>) {
  return (
    <Tag className={`${GROUND[ground]} ${className}`} {...rest}>
      {inset ? <Shell className={shellClassName}>{children}</Shell> : children}
    </Tag>
  );
}
