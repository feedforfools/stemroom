'use client';

import { useId, useRef } from 'react';
import type { SongListItem } from '@stemroom/shared';
import { en } from '@/i18n/en';
import { item, menuBox, placeMenu } from '../player/DownloadMenu.tsx';
import Icon from '../ui/Icon.tsx';

const t = en.setlist;
export type LyricsSong = Pick<SongListItem, 'slug' | 'title' | 'setlistPosition' | 'hasLyrics'>;

// DL-8: the lyrics PDFs. A song without one stays in the list, so that everybody sees what is still to come.
export default function LyricsMenu({ songs, busy, onAll }: { songs: LyricsSong[]; busy: boolean; onAll: () => void }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const none = !songs.some((s) => s.hasLyrics);
  const close = () => menu.current?.hidePopover();

  return (
    <>
      <button ref={button} type="button" className="btn px-2" popoverTarget={id} disabled={none} title={none ? t.noLyricsAtAll : en.player.lyrics}>
        <Icon name="lyrics" size={18} />
        {en.player.lyrics}
        <Icon name="chevronRight" size={12} className="rotate-90" />
      </button>
      <div ref={menu} id={id} popover="auto" role="group" aria-label={en.player.lyrics} className={menuBox} onBeforeToggle={(e) => placeMenu(e, button.current)}>
        <div className="label px-2 py-1.5">{t.lyricsHeading}</div>
        <button
          type="button"
          className={`${item} font-semibold`}
          disabled={busy}
          onClick={() => {
            close();
            onAll();
          }}
        >
          {t.allLyrics}
        </button>
        {songs.map((s) =>
          s.hasLyrics ? (
            <a key={s.slug} href={`/api/songs/${s.slug}/lyrics`} download className={`${item} hover:bg-surface-2`} onClick={close}>
              <span className="min-w-0 truncate">{s.title}</span>
              <span className="shrink-0 font-mono text-xs text-fg-muted">PDF</span>
            </a>
          ) : (
            <div key={s.slug} className={`${item} text-fg-subtle`}>
              <span className="min-w-0 truncate">{s.title}</span>
              <span className="shrink-0 text-xs">{en.player.noLyrics}</span>
            </div>
          ),
        )}
      </div>
    </>
  );
}
