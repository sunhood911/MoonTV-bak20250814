/* eslint-disable @typescript-eslint/no-explicit-any */

'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';

import {
  clearAllFavorites,
  getAllFavorites,
  getAllPlayRecords,
  subscribeToDataUpdates,
} from '@/lib/db.client';

import DoubanCardSkeleton from '@/components/DoubanCardSkeleton';
import PageLayout from '@/components/PageLayout';
import VideoCard from '@/components/VideoCard';

interface FavoriteItem {
  id: string;
  source: string;
  title: string;
  poster: string;
  episodes: number;
  source_name: string;
  currentEpisode?: number;
  search_title?: string;
}

function FavoritesPageClient() {
  const [favoriteItems, setFavoriteItems] = useState<FavoriteItem[]>([]);
  const [loading, setLoading] = useState(true);

  const updateFavoriteItems = useCallback(
    async (allFavorites: Record<string, any>) => {
      const allPlayRecords = await getAllPlayRecords();

      const sorted = Object.entries(allFavorites)
        .sort(([, a], [, b]) => b.save_time - a.save_time)
        .map(([key, fav]) => {
          const plusIndex = key.indexOf('+');
          const source = key.slice(0, plusIndex);
          const id = key.slice(plusIndex + 1);
          const playRecord = allPlayRecords[key];

          return {
            id,
            source,
            title: fav.title,
            year: fav.year,
            poster: fav.cover,
            episodes: fav.total_episodes,
            source_name: fav.source_name,
            currentEpisode: playRecord?.index,
            search_title: fav?.search_title,
          } as FavoriteItem;
        });
      setFavoriteItems(sorted);
    },
    []
  );

  useEffect(() => {
    let active = true;

    const loadFavorites = async () => {
      try {
        const allFavorites = await getAllFavorites();
        if (active) {
          await updateFavoriteItems(allFavorites);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadFavorites();

    const unsubscribe = subscribeToDataUpdates(
      'favoritesUpdated',
      (newFavorites: Record<string, any>) => {
        if (active) {
          updateFavoriteItems(newFavorites);
        }
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [updateFavoriteItems]);

  return (
    <PageLayout activePath='/favorites'>
      <div className='px-4 sm:px-10 py-4 sm:py-8 overflow-visible'>
        <div className='max-w-[95%] mx-auto'>
          <div className='mb-8 flex items-center justify-between'>
            <h2 className='text-xl sm:text-2xl font-bold text-gray-800 dark:text-gray-200'>
              我的收藏
            </h2>
            {favoriteItems.length > 0 && (
              <button
                className='text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
                onClick={async () => {
                  await clearAllFavorites();
                  setFavoriteItems([]);
                }}
              >
                清空
              </button>
            )}
          </div>

          <div className='justify-start grid grid-cols-3 gap-x-2 gap-y-14 sm:gap-y-20 px-0 sm:px-2 sm:grid-cols-[repeat(auto-fill,_minmax(11rem,_1fr))] sm:gap-x-8'>
            {loading
              ? Array.from({ length: 15 }, (_, index) => (
                  <DoubanCardSkeleton key={index} />
                ))
              : favoriteItems.map((item) => (
                  <div key={`${item.source}+${item.id}`} className='w-full'>
                    <VideoCard
                      query={item.search_title}
                      {...item}
                      from='favorite'
                      type={item.episodes > 1 ? 'tv' : ''}
                    />
                  </div>
                ))}
            {!loading && favoriteItems.length === 0 && (
              <div className='col-span-full text-center text-gray-500 py-8 dark:text-gray-400'>
                暂无收藏内容
              </div>
            )}
          </div>
        </div>
      </div>
    </PageLayout>
  );
}

export default function FavoritesPage() {
  return (
    <Suspense>
      <FavoritesPageClient />
    </Suspense>
  );
}
