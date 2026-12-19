/* eslint-disable no-console */

'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';

import type { SearchResult } from '@/lib/types';

import DoubanCardSkeleton from '@/components/DoubanCardSkeleton';
import PageLayout from '@/components/PageLayout';
import VideoCard from '@/components/VideoCard';

type SourceCategoryType = 'short' | 'ai';

const PAGE_SIZE = 25;

function SourceCategoryPageClient() {
  const searchParams = useSearchParams();
  const rawType = searchParams.get('type');
  const type: SourceCategoryType = rawType === 'ai' ? 'ai' : 'short';

  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  const requestVersionRef = useRef(0);
  const pageRef = useRef(1);
  const loadingMoreRef = useRef(false);
  const loadingRef = useRef<HTMLDivElement>(null);

  const fetchPage = useCallback(
    async (page: number) => {
      const response = await fetch(
        `/api/source-category?type=${type}&page=${page}`
      );
      if (!response.ok) {
        throw new Error('获取分类内容失败');
      }
      const data = await response.json();
      return {
        results: (data.results || []) as SearchResult[],
        hasMore: Boolean(data.hasMore),
      };
    },
    [type]
  );

  useEffect(() => {
    const version = (requestVersionRef.current += 1);
    pageRef.current = 1;
    loadingMoreRef.current = false;
    setResults([]);
    setHasMore(true);
    setLoading(true);
    setLoadingMore(false);

    (async () => {
      try {
        const data = await fetchPage(1);
        if (version !== requestVersionRef.current) return;
        setResults(data.results);
        setHasMore(data.hasMore);
      } catch (error) {
        console.error(error);
        if (version !== requestVersionRef.current) return;
        setResults([]);
        setHasMore(false);
      } finally {
        if (version === requestVersionRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => {
      requestVersionRef.current += 1;
    };
  }, [fetchPage]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMoreRef.current || !hasMore) return;

    const version = requestVersionRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);

    try {
      const nextPage = pageRef.current + 1;
      const data = await fetchPage(nextPage);
      if (version !== requestVersionRef.current) return;

      pageRef.current = nextPage;
      setResults((prev) => {
        const seen = new Set(prev.map((item) => `${item.source}+${item.id}`));
        const nextItems = data.results.filter((item) => {
          const key = `${item.source}+${item.id}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        return [...prev, ...nextItems];
      });
      setHasMore(data.hasMore);
    } catch (error) {
      console.error(error);
      if (version === requestVersionRef.current) {
        setHasMore(false);
      }
    } finally {
      if (version === requestVersionRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [fetchPage, hasMore, loading]);

  useEffect(() => {
    if (!hasMore || loadingMore || loading) return;
    const target = loadingRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMore();
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(target);

    return () => observer.disconnect();
  }, [hasMore, loadingMore, loading, loadMore]);

  const pageTitle = type === 'ai' ? 'AI剧' : '短剧';
  const pageDescription =
    type === 'ai'
      ? '来自各视频源的 AI 短剧与 AI 漫剧内容'
      : '来自各视频站的短剧内容';

  return (
    <PageLayout activePath={`/category?type=${type}`}>
      <div className='px-4 sm:px-10 py-4 sm:py-8 overflow-visible'>
        <div className='mb-6 sm:mb-8'>
          <h1 className='text-2xl sm:text-3xl font-bold text-gray-800 mb-1 sm:mb-2 dark:text-gray-200'>
            {pageTitle}
          </h1>
          <p className='text-sm sm:text-base text-gray-600 dark:text-gray-400'>
            {pageDescription}
          </p>
        </div>

        <div className='max-w-[95%] mx-auto overflow-visible'>
          <div className='justify-start grid grid-cols-3 gap-x-2 gap-y-14 px-0 sm:px-2 sm:grid-cols-[repeat(auto-fill,minmax(160px,1fr))] sm:gap-x-8 sm:gap-y-20'>
            {loading
              ? Array.from({ length: PAGE_SIZE }, (_, index) => (
                  <DoubanCardSkeleton key={index} />
                ))
              : results.map((item) => (
                  <div key={`${item.source}-${item.id}`} className='w-full'>
                    <VideoCard
                      id={item.id}
                      title={item.title}
                      poster={item.poster}
                      episodes={item.episodes?.length || 0}
                      source={item.source}
                      source_name={item.source_name}
                      year={item.year}
                      from='search'
                      type={item.episodes?.length > 1 ? 'tv' : 'movie'}
                    />
                  </div>
                ))}
          </div>

          {hasMore && !loading && (
            <div ref={loadingRef} className='flex justify-center mt-12 py-8'>
              {loadingMore && (
                <div className='flex items-center gap-2'>
                  <div className='animate-spin rounded-full h-6 w-6 border-b-2 border-green-500'></div>
                  <span className='text-gray-600 dark:text-gray-400'>
                    加载中...
                  </span>
                </div>
              )}
            </div>
          )}

          {!hasMore && results.length > 0 && !loading && (
            <div className='text-center text-gray-500 py-8 dark:text-gray-400'>
              已加载全部内容
            </div>
          )}

          {!loading && results.length === 0 && (
            <div className='text-center text-gray-500 py-8 dark:text-gray-400'>
              暂无相关内容
            </div>
          )}
        </div>
      </div>
    </PageLayout>
  );
}

export default function SourceCategoryPage() {
  return (
    <Suspense>
      <SourceCategoryPageClient />
    </Suspense>
  );
}
