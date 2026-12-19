import { type ApiSite, API_CONFIG } from '@/lib/config';
import { type ApiSearchItem, parseApiItem } from '@/lib/downstream';
import type { SearchResult } from '@/lib/types';

export type SourceCategoryType = 'short' | 'ai';

interface SourceClass {
  type_id: string | number;
  type_name: string;
}

interface SourceClassResponse {
  class?: SourceClass[];
}

interface SourceVideoListResponse {
  list?: ApiSearchItem[];
}

interface CachedClasses {
  classes: SourceClass[];
  expiresAt: number;
}

const CLASS_CACHE_TTL = 10 * 60 * 1000;
const CLASS_FETCH_TIMEOUT = 8000;
const VIDEO_FETCH_TIMEOUT = 10000;
const SOURCE_CATEGORY_TIMEOUT = 15000;

const classCache = new Map<string, CachedClasses>();
const inFlightClassRequests = new Map<string, Promise<SourceClass[]>>();

// 部分资源站没有单独的“短剧”分类，而是按短剧题材拆分分类
const SHORT_DRAMA_THEME_NAMES = new Set([
  '女频恋爱',
  '反转爽剧',
  '古装仙侠',
  '年代穿越',
  '穿越年代',
  '脑洞悬疑',
  '现代都市',
  '言情总裁',
  '重生民国',
  '成长逆袭',
]);

const fetchJsonWithTimeout = async <T>(
  url: string,
  timeoutMs: number
): Promise<T> => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: API_CONFIG.search.headers,
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeoutId);
  }
};

const withTimeout = async <T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T
): Promise<T> => {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timeoutId = setTimeout(() => resolve(fallback), timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
};

const resolveApiUrl = (site: ApiSite, query: string): string => {
  const separator = site.api.includes('?') ? '&' : '?';
  return `${site.api}${separator}${query}`;
};

const getClassesForSite = async (site: ApiSite): Promise<SourceClass[]> => {
  const cached = classCache.get(site.api);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.classes;
  }

  const existingRequest = inFlightClassRequests.get(site.api);
  if (existingRequest) {
    return existingRequest;
  }

  const request = (async () => {
    try {
      const data = await fetchJsonWithTimeout<SourceClassResponse>(
        resolveApiUrl(site, 'ac=list'),
        CLASS_FETCH_TIMEOUT
      );
      const classes = (Array.isArray(data.class) ? data.class : [])
        .filter(
          (item) =>
            item &&
            item.type_id !== undefined &&
            typeof item.type_name === 'string'
        )
        .map((item) => ({
          type_id: item.type_id,
          type_name: item.type_name.trim(),
        }));
      classCache.set(site.api, {
        classes,
        expiresAt: Date.now() + CLASS_CACHE_TTL,
      });
      return classes;
    } catch {
      // 源暂时不可用时短时间缓存空结果，避免每次翻页都等待超时
      classCache.set(site.api, {
        classes: [],
        expiresAt: Date.now() + 2 * 60 * 1000,
      });
      return [] as SourceClass[];
    } finally {
      inFlightClassRequests.delete(site.api);
    }
  })();

  inFlightClassRequests.set(site.api, request);
  return request;
};

const isAiCategoryName = (name: string): boolean => /ai/i.test(name);

const getMatchingClasses = (
  classes: SourceClass[],
  type: SourceCategoryType
): SourceClass[] => {
  if (type === 'ai') {
    return classes.filter((item) => isAiCategoryName(item.type_name));
  }

  const shortDramaClasses = classes.filter(
    (item) =>
      item.type_name.includes('短剧') && !isAiCategoryName(item.type_name)
  );
  if (shortDramaClasses.length > 0) {
    return shortDramaClasses;
  }

  return classes.filter((item) => SHORT_DRAMA_THEME_NAMES.has(item.type_name));
};

const fetchVideosForClass = async (
  site: ApiSite,
  typeId: string | number,
  page: number
): Promise<SearchResult[]> => {
  const data = await fetchJsonWithTimeout<SourceVideoListResponse>(
    resolveApiUrl(
      site,
      `ac=videolist&t=${encodeURIComponent(String(typeId))}&pg=${page}`
    ),
    VIDEO_FETCH_TIMEOUT
  );
  const list = Array.isArray(data.list) ? data.list : [];
  return list.map((item) => parseApiItem(item, site));
};

export async function fetchSourceCategoryResults(
  sites: ApiSite[],
  type: SourceCategoryType,
  page: number
): Promise<SearchResult[]> {
  const pageResults = await Promise.all(
    sites.map((site) => {
      const task = (async () => {
        try {
          const classes = await getClassesForSite(site);
          const matchingClasses = getMatchingClasses(classes, type);
          if (matchingClasses.length === 0) {
            return [] as SearchResult[];
          }

          const groups = await Promise.all(
            matchingClasses.map(async (sourceClass) => {
              try {
                return await fetchVideosForClass(
                  site,
                  sourceClass.type_id,
                  page
                );
              } catch {
                return [] as SearchResult[];
              }
            })
          );
          return groups.flat();
        } catch {
          return [] as SearchResult[];
        }
      })();

      return withTimeout(task, SOURCE_CATEGORY_TIMEOUT, [] as SearchResult[]);
    })
  );

  const seen = new Set<string>();
  return pageResults.flat().filter((item) => {
    const key = `${item.source}+${item.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
