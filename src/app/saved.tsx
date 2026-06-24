// Saved Games — library backed by AsyncStorage. Ported from the prototype (09): a Home/search/settings
// header, a sort dropdown, type filter chips (All / Position / Score sheet), an optional search box, and
// a list of swipeable rows (swipe left → Export PGN / Delete). Empty state offers a scan CTA.

import { useCallback, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { router, useFocusEffect } from 'expo-router';

import { Screen } from '@/components/ui/Screen';
import { IconButton } from '@/components/ui/IconButton';
import { SettingsButton } from '@/components/ui/SettingsButton';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Board } from '@/components/Board';
import { Icon } from '@/components/Icon';
import { useApp } from '@/lib/AppContext';
import { C, sub } from '@/constants/colors';
import { boardForGame, deleteGame, loadGames, openGame } from '@/lib/games';
import { sharePGN } from '@/lib/share';
import type { TFn } from '@/lib/i18n';
import type { SavedGame, ScanType } from '@/types/chess';

type SortId = 'saved' | 'played' | 'event' | 'players' | 'result';
const SORT_IDS: SortId[] = ['saved', 'played', 'event', 'players', 'result'];
const SORT_KEY: Record<SortId, string> = {
  saved: 'saved.sortSaved', played: 'saved.sortPlayed', event: 'saved.sortEvent',
  players: 'saved.sortPlayers', result: 'saved.sortResult',
};

const ts = (g: SavedGame) => g.savedAt ?? g.dateSaved ?? 0;
const lc = (v?: string) => (v || '').toLowerCase();

function sortGames(list: SavedGame[], sort: SortId): SavedGame[] {
  const a = [...list];
  if (sort === 'played') a.sort((x, y) => lc(y.datePlayed).localeCompare(lc(x.datePlayed)) || ts(y) - ts(x));
  else if (sort === 'event') a.sort((x, y) => lc(x.event).localeCompare(lc(y.event)) || ts(y) - ts(x));
  else if (sort === 'players') a.sort((x, y) => lc(x.white).localeCompare(lc(y.white)) || ts(y) - ts(x));
  else if (sort === 'result') a.sort((x, y) => lc(x.result).localeCompare(lc(y.result)) || ts(y) - ts(x));
  else a.sort((x, y) => ts(y) - ts(x)); // 'saved'
  return a;
}

// Position scans → "Position scan". Score sheets → event · players · result (whatever is present),
// falling back to a generic "Score sheet" label when none was filled in.
function subtitle(g: SavedGame, t: TFn): string {
  if (g.type === 'P') return t('saved.positionScan');
  const parts: string[] = [];
  if (g.event) parts.push(g.event);
  if ((g.white && g.white !== '—') || (g.black && g.black !== '—')) parts.push(`${g.white || '?'} vs ${g.black || '?'}`);
  if (g.result && g.result !== '*') parts.push(g.result);
  return parts.join(' · ') || t('saved.scoreSheet');
}

function TypeChip({ type }: { type: ScanType }) {
  return (
    <View className="absolute top-1 left-1 w-5 h-5 rounded-md items-center justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}>
      <Icon name={type === 'P' ? 'image' : 'fileText'} size={11} strokeWidth={2} color={C.white} />
    </View>
  );
}

function SwipeRow({ game, t, onExport, onDelete }: { game: SavedGame; t: TFn; onExport: () => void; onDelete: () => void }) {
  const { dark } = useApp();
  const ref = useRef<Swipeable>(null);
  const b = boardForGame(game);
  const act = (fn: () => void) => { ref.current?.close(); fn(); };
  return (
    <View className="rounded-[12px] overflow-hidden border border-line dark:border-line-d">
      <Swipeable
        ref={ref}
        overshootRight={false}
        renderRightActions={() => (
          <View className="flex-row">
            <Pressable onPress={() => act(onExport)} className="w-[76px] items-center justify-center gap-1 bg-sage">
              <Icon name="download" size={20} color={C.white} />
              <Text className="text-white text-[12px] font-medium">{t('saved.export')}</Text>
            </Pressable>
            <Pressable onPress={() => act(onDelete)} className="w-[76px] items-center justify-center gap-1" style={{ backgroundColor: '#3a3d42' }}>
              <Icon name="trash" size={20} color={C.white} />
              <Text className="text-white text-[12px] font-medium">{t('common.delete')}</Text>
            </Pressable>
          </View>
        )}>
        <Pressable
          onPress={() => openGame(game)}
          className="flex-row items-center gap-3 p-3 bg-card dark:bg-card-d active:bg-black/[0.02] dark:active:bg-white/[0.04]">
          <View className="rounded-[8px] overflow-hidden border border-line dark:border-line-d">
            <Board position={b.pos} size={60} arrows={b.arrow ? [{ from: b.arrow[0], to: b.arrow[1], width: 3 }] : null} />
            <TypeChip type={game.type} />
          </View>
          <View className="flex-1">
            <Text numberOfLines={1} className="text-[15px] font-semibold text-ink dark:text-ink-d">{game.title}</Text>
            <Text numberOfLines={1} className="text-[13px] mt-0.5 text-sub dark:text-sub-d">{subtitle(game, t)}</Text>
          </View>
          <Icon name="chevronRight" size={18} color={sub(dark)} />
        </Pressable>
      </Swipeable>
    </View>
  );
}

export default function Saved() {
  const { t, dark, toast } = useApp();
  const [games, setGames] = useState<SavedGame[]>([]);
  const [sort, setSort] = useState<SortId>('saved');
  const [filter, setFilter] = useState<'all' | ScanType>('all');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [sortMenu, setSortMenu] = useState(false);
  const [anchor, setAnchor] = useState({ x: 20, y: 140 });
  const sortBtnRef = useRef<View>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      loadGames().then((g) => { if (active) setGames(g); }).catch(() => { if (active) toast(t('saved.loadFailed')); });
      return () => { active = false; };
    }, []),
  );

  async function remove(id: string) {
    const { games: next, ok } = await deleteGame(id);
    if (ok) { setGames(next); toast(t('saved.removed')); }
    else toast(t('saved.deleteFailed'));
  }
  async function exportGame(g: SavedGame) {
    const ok = await sharePGN(g, g.type === 'P' ? 'chesscopilot-position.pgn' : 'chesscopilot-game.pgn');
    if (ok) toast(t('gameReview.exported'));
  }
  function openSortMenu() {
    sortBtnRef.current?.measureInWindow((x, y, _w, h) => { setAnchor({ x, y: y + h + 6 }); setSortMenu(true); });
  }
  function toggleSearch() {
    setSearching((s) => {
      if (s) setQuery('');
      return !s;
    });
  }

  const q = query.trim().toLowerCase();
  const visible = sortGames(
    games.filter(
      (g) =>
        (filter === 'all' || g.type === filter) &&
        (!q || g.title.toLowerCase().includes(q) || lc(g.event).includes(q) || lc(g.white).includes(q) || lc(g.black).includes(q)),
    ),
    sort,
  );

  const chips: { id: 'all' | ScanType; label: string }[] = [
    { id: 'all', label: t('home.all') },
    { id: 'P', label: t('saved.filterPosition') },
    { id: 'S', label: t('saved.filterSheet') },
  ];

  return (
    <Screen>
      {/* header */}
      <View className="flex-row items-center justify-between px-2 pb-1">
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} hitSlop={6} className="flex-row items-center px-1 min-h-[44px] active:opacity-60">
          <Icon name="chevronLeft" size={19} color={C.sage} />
          <Text className="text-sage text-[16px] font-medium ml-0.5">{t('common.home')}</Text>
        </Pressable>
        <Text className="text-[16px] font-semibold text-ink dark:text-ink-d">{t('home.savedGames')}</Text>
        <View className="flex-row items-center">
          <IconButton name="search" label={t('saved.search')} onPress={toggleSearch} />
          <SettingsButton />
        </View>
      </View>

      {/* search box (toggled by the header search icon) */}
      {searching && (
        <View className="px-5 pt-1 pb-2">
          <View className="flex-row items-center gap-2 h-11 px-3.5 rounded-full bg-card dark:bg-card-d border border-line dark:border-line-d">
            <Icon name="search" size={17} color={sub(dark)} />
            <TextInput
              autoFocus value={query} onChangeText={setQuery}
              placeholder={t('saved.search')} placeholderTextColor={dark ? '#5d6065' : '#B7AE9D'}
              className="flex-1 text-[15px] text-ink dark:text-ink-d"
            />
            {query.length > 0 && (
              <Pressable onPress={() => setQuery('')} hitSlop={8}><Icon name="x" size={16} color={sub(dark)} /></Pressable>
            )}
          </View>
        </View>
      )}

      {/* sort dropdown trigger */}
      <View className="px-5 pt-1">
        <Pressable
          ref={sortBtnRef} onPress={openSortMenu}
          className="flex-row items-center gap-1.5 h-9 px-3 rounded-full bg-card dark:bg-card-d border border-line dark:border-line-d self-start active:opacity-80">
          <Icon name="arrowUpDown" size={15} color={sub(dark)} />
          <Text className="text-[13px] font-medium text-ink dark:text-ink-d">{t(SORT_KEY[sort])}</Text>
          <Icon name="chevronDown" size={14} color={sub(dark)} />
        </Pressable>
      </View>

      {/* filter chips */}
      <View className="flex-row px-5 pt-3 pb-2" style={{ gap: 6 }}>
        {chips.map((c) => {
          const on = filter === c.id;
          return (
            <Pressable
              key={c.id} onPress={() => setFilter(c.id)}
              className={'h-9 px-3.5 rounded-full items-center justify-center ' +
                (on ? 'bg-sage' : 'bg-card dark:bg-card-d border border-line dark:border-line-d')}>
              <Text className={'text-[13px] font-medium ' + (on ? 'text-white' : 'text-sub dark:text-sub-d')}>{c.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* list / empty state */}
      {visible.length === 0 ? (
        <View className="flex-1 items-center justify-center px-10 -mt-8">
          <View className="w-20 h-20 rounded-3xl items-center justify-center bg-sage/10">
            <Icon name="bookmark" size={32} color={C.sage} />
          </View>
          <Text className="mt-4 text-[17px] font-semibold text-ink dark:text-ink-d">{t('saved.emptyTitle')}</Text>
          <Text className="mt-1.5 text-[14px] text-sub dark:text-sub-d text-center leading-snug">{t('saved.empty')}</Text>
          {games.length === 0 && (
            <View className="mt-5 w-full max-w-[220px]">
              <PrimaryButton icon="camera" onPress={() => router.push({ pathname: '/camera', params: { mode: 'board' } })}>
                {t('saved.scanNow')}
              </PrimaryButton>
            </View>
          )}
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerClassName="px-5 pb-10" contentContainerStyle={{ gap: 10 }}>
          {visible.map((g) => (
            <SwipeRow key={g.id} game={g} t={t} onExport={() => exportGame(g)} onDelete={() => remove(g.id)} />
          ))}
        </ScrollView>
      )}

      {/* sort menu (anchored dropdown) */}
      <Modal visible={sortMenu} transparent animationType="fade" onRequestClose={() => setSortMenu(false)}>
        <Pressable className="flex-1" onPress={() => setSortMenu(false)}>
          <View
            className="absolute w-52 rounded-xl bg-card dark:bg-card-d border border-line dark:border-line-d overflow-hidden"
            style={{ top: anchor.y, left: anchor.x, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 12 }}>
            {SORT_IDS.map((id, i) => {
              const on = sort === id;
              return (
                <Pressable
                  key={id} onPress={() => { setSort(id); setSortMenu(false); }}
                  className={'flex-row items-center justify-between px-4 py-3 active:bg-black/5 dark:active:bg-white/5 ' +
                    (i ? 'border-t border-line dark:border-line-d' : '')}>
                  <Text className={'text-[14px] ' + (on ? 'text-sage font-semibold' : 'text-ink dark:text-ink-d')}>{t(SORT_KEY[id])}</Text>
                  {on && <Icon name="check" size={15} strokeWidth={2} color={C.sage} />}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </Screen>
  );
}
