/* eslint-disable @typescript-eslint/no-explicit-any, no-console */

'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';

import {
  type DoubanRangeScanState,
  createDoubanRangeScanState,
  fetchDoubanBrowsePage,
  fetchDoubanRangePage,
  getDoubanList,
} from '@/lib/douban.client';
import {
  type DoubanContentType,
  type DoubanQuickFilters,
  DEFAULT_DOUBAN_FILTERS,
  isYearRange,
} from '@/lib/doubanFilters';
import { DoubanItem } from '@/lib/types';

import DoubanCardSkeleton from '@/components/DoubanCardSkeleton';
import DoubanCustomSelector from '@/components/DoubanCustomSelector';
import DoubanSelector from '@/components/DoubanSelector';
import PageLayout from '@/components/PageLayout';
import VideoCard from '@/components/VideoCard';

const PAGE_SIZE = 25;
const STANDARD_TYPES: DoubanContentType[] = ['movie', 'tv', 'show', 'anime'];

interface CustomCategory {
  name: string;
  type: 'movie' | 'tv';
  query: string;
}

interface StoredFilters extends DoubanQuickFilters {
  contentType: string;
}

function DoubanPageClient() {
  const searchParams = useSearchParams();
  const rawType = searchParams.get('type') || 'movie';
  const type =
    rawType === 'custom' ||
    STANDARD_TYPES.includes(rawType as DoubanContentType)
      ? rawType
      : 'movie';
  const isCustom = type === 'custom';
  const isStandard = !isCustom;
  const standardType = (isStandard ? type : 'movie') as DoubanContentType;

  const [doubanData, setDoubanData] = useState<DoubanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const [customCategories, setCustomCategories] = useState<CustomCategory[]>(
    []
  );
  const [customType, setCustomType] = useState<'movie' | 'tv'>('movie');
  const [customQuery, setCustomQuery] = useState('');

  const [filters, setFilters] = useState<StoredFilters>({
    contentType: type,
    ...DEFAULT_DOUBAN_FILTERS,
  });

  const loadingRef = useRef<HTMLDivElement>(null);
  const requestVersionRef = useRef(0);
  const pageIndexRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const rangeStateRef = useRef<DoubanRangeScanState | null>(null);

  const filtersForPage: DoubanQuickFilters =
    isStandard && filters.contentType === type
      ? {
          type: filters.type,
          region: filters.region,
          year: filters.year,
        }
      : DEFAULT_DOUBAN_FILTERS;

  const queryKey = isCustom
    ? customQuery
      ? `custom|${customType}|${customQuery}`
      : ''
    : isStandard
    ? `${type}|${filtersForPage.type}|${filtersForPage.region}|${filtersForPage.year}`
    : '';

  // 获取 runtimeConfig 中的自定义分类数据
  useEffect(() => {
    const runtimeConfig = (window as any).RUNTIME_CONFIG;
    const categories = runtimeConfig?.CUSTOM_CATEGORIES;
    if (Array.isArray(categories) && categories.length > 0) {
      setCustomCategories(categories as CustomCategory[]);
    }
  }, []);

  // 类型切换时重置快捷筛选条件
  useEffect(() => {
    setFilters({ contentType: type, ...DEFAULT_DOUBAN_FILTERS });
  }, [type]);

  // 自定义分类：优先选择电影，否则选择第一个可用类型
  useEffect(() => {
    if (!isCustom || customCategories.length === 0) return;
    const availableTypes = Array.from(
      new Set(customCategories.map((cat) => cat.type))
    );
    const fallbackType = (availableTypes[0] || 'movie') as 'movie' | 'tv';
    const selectedType: 'movie' | 'tv' = availableTypes.includes('movie')
      ? 'movie'
      : fallbackType;
    const firstCategory = customCategories.find(
      (cat) => cat.type === selectedType
    );
    if (firstCategory) {
      setCustomType(firstCategory.type);
      setCustomQuery(firstCategory.query);
    }
  }, [isCustom, customCategories]);

  // 将最新参数保存到 ref，供异步分页函数读取，避免闭包拿到旧值
  const paramsRef = useRef({
    isCustom,
    standardType,
    filters: filtersForPage,
    customType,
    customQuery,
    customCategories,
    queryKey,
  });
  paramsRef.current = {
    isCustom,
    standardType,
    filters: filtersForPage,
    customType,
    customQuery,
    customCategories,
    queryKey,
  };

  const fetchPage = useCallback(async (pageIndex: number) => {
    const params = paramsRef.current;

    if (params.isCustom) {
      const selectedCategory = params.customCategories.find(
        (cat) =>
          cat.type === params.customType && cat.query === params.customQuery
      );
      if (!selectedCategory) {
        throw new Error('没有找到对应的分类');
      }
      const data = await getDoubanList({
        tag: selectedCategory.query,
        type: selectedCategory.type,
        pageLimit: PAGE_SIZE,
        pageStart: pageIndex * PAGE_SIZE,
      });
      const list = data.list ?? [];
      return { list, hasMore: list.length > 0 };
    }

    if (isYearRange(params.filters.year)) {
      let cursor = rangeStateRef.current;
      if (!cursor || cursor.key !== params.queryKey) {
        cursor = createDoubanRangeScanState(params.queryKey);
        rangeStateRef.current = cursor;
      }
      return fetchDoubanRangePage({
        contentType: params.standardType,
        filters: params.filters,
        limit: PAGE_SIZE,
        cursor,
      });
    }

    return fetchDoubanBrowsePage({
      contentType: params.standardType,
      filters: params.filters,
      pageStart: pageIndex * PAGE_SIZE,
      pageSize: PAGE_SIZE,
    });
  }, []);

  // 条件变化时重新加载第一页
  useEffect(() => {
    if (!queryKey) {
      requestVersionRef.current += 1;
      rangeStateRef.current = null;
      loadingMoreRef.current = false;
      if (isCustom) {
        setLoading(false);
        setDoubanData([]);
        setHasMore(false);
        setIsLoadingMore(false);
      }
      return;
    }

    const version = (requestVersionRef.current += 1);
    rangeStateRef.current = null;
    loadingMoreRef.current = false;
    pageIndexRef.current = 1;
    setLoading(true);
    setDoubanData([]);
    setHasMore(true);
    setIsLoadingMore(false);

    const timer = setTimeout(async () => {
      try {
        const result = await fetchPage(0);
        if (version !== requestVersionRef.current) return;
        setDoubanData(result.list);
        setHasMore(result.hasMore);
      } catch (err) {
        console.error(err);
        if (version !== requestVersionRef.current) return;
        setDoubanData([]);
        setHasMore(false);
      } finally {
        if (version === requestVersionRef.current) {
          setLoading(false);
        }
      }
    }, 80);

    return () => clearTimeout(timer);
  }, [queryKey, isCustom, fetchPage]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMoreRef.current || !hasMore) return;

    const version = requestVersionRef.current;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    const pageIndex = pageIndexRef.current;

    try {
      const params = paramsRef.current;
      const rangeMode = !params.isCustom && isYearRange(params.filters.year);
      let result = await fetchPage(pageIndex);
      if (version !== requestVersionRef.current) return;

      // 区间扫描一次请求可能没有命中，继续扫描几次再返回
      let attempts = 0;
      while (
        rangeMode &&
        result.list.length === 0 &&
        result.hasMore &&
        attempts < 3
      ) {
        result = await fetchPage(pageIndex);
        if (version !== requestVersionRef.current) return;
        attempts += 1;
      }

      if (result.list.length > 0) {
        setDoubanData((prev) => [...prev, ...result.list]);
        if (!rangeMode) {
          pageIndexRef.current = pageIndex + 1;
        }
        setHasMore(result.hasMore);
      } else {
        setHasMore(rangeMode ? result.hasMore : false);
      }
    } catch (err) {
      console.error(err);
      if (version === requestVersionRef.current) {
        setHasMore(false);
      }
    } finally {
      if (version === requestVersionRef.current) {
        loadingMoreRef.current = false;
        setIsLoadingMore(false);
      }
    }
  }, [loading, hasMore, fetchPage]);

  // 自动加载更多
  useEffect(() => {
    if (!hasMore || isLoadingMore || loading) return;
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
  }, [hasMore, isLoadingMore, loading, loadMore]);

  const handleFilterChange = useCallback(
    (key: keyof DoubanQuickFilters, value: string) => {
      setFilters((prev) => {
        const base =
          prev.contentType === standardType
            ? prev
            : { contentType: standardType, ...DEFAULT_DOUBAN_FILTERS };
        return { ...base, [key]: value };
      });
    },
    [standardType]
  );

  const handleCustomPrimaryChange = useCallback(
    (value: string) => {
      const selectedType = value as 'movie' | 'tv';
      const firstCategory = customCategories.find(
        (cat) => cat.type === selectedType
      );
      setCustomType(selectedType);
      if (firstCategory) {
        setCustomQuery(firstCategory.query);
      }
    },
    [customCategories]
  );

  const handleCustomSecondaryChange = useCallback((value: string) => {
    setCustomQuery(value);
  }, []);

  const getPageTitle = () => {
    return type === 'movie'
      ? '电影'
      : type === 'tv'
      ? '电视剧'
      : type === 'anime'
      ? '动漫'
      : type === 'show'
      ? '综艺'
      : '自定义';
  };

  const getPageDescription = () => {
    return '来自豆瓣的精选内容';
  };

  const getActivePath = () => {
    const params = new URLSearchParams();
    if (type) params.set('type', type);

    const queryString = params.toString();
    return `/douban${queryString ? `?${queryString}` : ''}`;
  };

  return (
    <PageLayout activePath={getActivePath()}>
      <div className='px-4 sm:px-10 py-4 sm:py-8 overflow-visible'>
        {/* 页面标题和快捷筛选 */}
        <div className='mb-6 sm:mb-8 space-y-4 sm:space-y-6'>
          <div>
            <h1 className='text-2xl sm:text-3xl font-bold text-gray-800 mb-1 sm:mb-2 dark:text-gray-200'>
              {getPageTitle()}
            </h1>
            <p className='text-sm sm:text-base text-gray-600 dark:text-gray-400'>
              {getPageDescription()}
            </p>
          </div>

          <div className='bg-white/60 dark:bg-gray-800/40 rounded-2xl p-4 sm:p-6 border border-gray-200/30 dark:border-gray-700/30 backdrop-blur-sm'>
            {isCustom ? (
              <DoubanCustomSelector
                customCategories={customCategories}
                primarySelection={customType}
                secondarySelection={customQuery}
                onPrimaryChange={handleCustomPrimaryChange}
                onSecondaryChange={handleCustomSecondaryChange}
              />
            ) : (
              <DoubanSelector
                categoryType={standardType}
                filters={filtersForPage}
                onChange={handleFilterChange}
              />
            )}
          </div>
        </div>

        {/* 内容展示区域 */}
        <div className='max-w-[95%] mx-auto mt-8 overflow-visible'>
          <div className='justify-start grid grid-cols-3 gap-x-2 gap-y-12 px-0 sm:px-2 sm:grid-cols-[repeat(auto-fill,minmax(160px,1fr))] sm:gap-x-8 sm:gap-y-20'>
            {loading
              ? Array.from({ length: PAGE_SIZE }, (_, index) => (
                  <DoubanCardSkeleton key={index} />
                ))
              : doubanData.map((item, index) => (
                  <div key={`${item.title}-${index}`} className='w-full'>
                    <VideoCard
                      from='douban'
                      title={item.title}
                      poster={item.poster}
                      douban_id={Number(item.id)}
                      rate={item.rate}
                      year={item.year}
                      type={type === 'movie' ? 'movie' : ''}
                    />
                  </div>
                ))}
          </div>

          {/* 加载更多指示器 */}
          {hasMore && !loading && (
            <div ref={loadingRef} className='flex justify-center mt-12 py-8'>
              {isLoadingMore && (
                <div className='flex items-center gap-2'>
                  <div className='animate-spin rounded-full h-6 w-6 border-b-2 border-green-500'></div>
                  <span className='text-gray-600'>加载中...</span>
                </div>
              )}
            </div>
          )}

          {/* 没有更多数据提示 */}
          {!hasMore && doubanData.length > 0 && !loading && (
            <div className='text-center text-gray-500 py-8'>已加载全部内容</div>
          )}

          {/* 空状态 */}
          {!loading && doubanData.length === 0 && (
            <div className='text-center text-gray-500 py-8'>暂无相关内容</div>
          )}
        </div>
      </div>
    </PageLayout>
  );
}

export default function DoubanPage() {
  return (
    <Suspense>
      <DoubanPageClient />
    </Suspense>
  );
}
