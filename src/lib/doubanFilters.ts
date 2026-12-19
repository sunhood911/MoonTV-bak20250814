export type DoubanContentType = 'movie' | 'tv' | 'show' | 'anime';

export interface DoubanQuickFilters {
  type: string;
  region: string;
  year: string;
}

export const DOUBAN_ALL = '全部';

export const DEFAULT_DOUBAN_FILTERS: DoubanQuickFilters = {
  type: DOUBAN_ALL,
  region: DOUBAN_ALL,
  year: DOUBAN_ALL,
};

// 与 App 端 DoubanFilterBar 一致的筛选项（中文标签直接提交给豆瓣接口）
export const TYPE_OPTIONS: Record<DoubanContentType, string[]> = {
  movie: [
    DOUBAN_ALL,
    '剧情',
    '喜剧',
    '爱情',
    '动作',
    '动画',
    '科幻',
    '悬疑',
    '犯罪',
    '惊悚',
    '冒险',
    '音乐',
    '历史',
    '奇幻',
    '恐怖',
    '战争',
    '传记',
    '歌舞',
    '武侠',
    '情色',
    '灾难',
    '西部',
    '纪录片',
    '短片',
    '同性',
  ],
  tv: [
    DOUBAN_ALL,
    '剧情',
    '喜剧',
    '爱情',
    '动作',
    '动画',
    '悬疑',
    '武侠',
    '古装',
    '家庭',
    '犯罪',
    '科幻',
    '恐怖',
    '历史',
    '战争',
    '冒险',
    '传记',
    '奇幻',
    '惊悚',
    '灾难',
    '歌舞',
    '音乐',
    '同性',
    '情色',
    '纪录片',
  ],
  show: [DOUBAN_ALL, '真人秀', '脱口秀', '音乐', '歌舞'],
  anime: [
    DOUBAN_ALL,
    '喜剧',
    '爱情',
    '动作',
    '冒险',
    '奇幻',
    '科幻',
    '悬疑',
    '治愈',
    '运动',
    '后宫',
    '校园',
    '日常',
    '热血',
    '恋爱',
    '国漫',
    '黑色幽默',
    '历史',
    '歌舞',
    '励志',
    '恶搞',
    '人性',
    '魔幻',
    '情色',
    '定格动画',
    '传记',
    '美国动画',
    '儿童',
    '二次元',
    '动物',
    '青春',
  ],
};

const MOVIE_REGIONS = [
  DOUBAN_ALL,
  '华语',
  '欧美',
  '美国',
  '中国',
  '中国大陆',
  '英国',
  '日本',
  '韩国',
  '法国',
  '德国',
  '意大利',
  '西班牙',
  '印度',
  '泰国',
  '俄罗斯',
  '加拿大',
  '澳大利亚',
  '爱尔兰',
  '瑞典',
  '巴西',
  '丹麦',
  '中国香港',
  '中国台湾',
];

const TV_REGIONS = [
  DOUBAN_ALL,
  '华语',
  '欧美',
  '国外',
  '美国',
  '中国',
  '中国大陆',
  '英国',
  '日本',
  '韩国',
  '泰国',
  '中国香港',
  '中国台湾',
  '意大利',
  '法国',
  '德国',
  '西班牙',
  '俄罗斯',
  '瑞典',
  '巴西',
  '丹麦',
  '印度',
  '加拿大',
  '爱尔兰',
  '澳大利亚',
];

export const REGION_OPTIONS: Record<DoubanContentType, string[]> = {
  movie: MOVIE_REGIONS,
  tv: TV_REGIONS,
  show: TV_REGIONS,
  anime: TV_REGIONS,
};

export const YEAR_OPTIONS = [
  DOUBAN_ALL,
  '最新',
  ...Array.from({ length: 28 }, (_, index) => String(2027 - index)),
  '1995-1999',
  '1985-1994',
  '1993以前',
  // 豆瓣官网筛选词表补充的年代标签
  '2020年代',
  '2010年代',
  '2000年代',
  '90年代',
  '80年代',
  '70年代',
  '60年代',
  '更早',
];

export interface YearRangeConfig {
  min: number;
  max: number;
  tags: string[];
}

// 自定义年代区间：豆瓣 recommend 只支持单一年份/年代标签，需要按标签流扫描后按年份精确过滤
export const YEAR_RANGE_CONFIG: Record<string, YearRangeConfig> = {
  '1995-1999': { min: 1995, max: 1999, tags: ['90年代'] },
  '1985-1994': { min: 1985, max: 1994, tags: ['90年代', '80年代'] },
  '1993以前': {
    min: 0,
    max: 1993,
    tags: ['90年代', '80年代', '70年代', '60年代', '更早'],
  },
};

export const isYearRange = (year: string): boolean =>
  Boolean(YEAR_RANGE_CONFIG[year]);

export const isAllFilterValue = (value: string): boolean =>
  !value || value === DOUBAN_ALL;

// 网页端/App 标签里的“中国”映射到豆瓣支持的“中国大陆”
export const normalizeDoubanRegion = (region: string): string => {
  if (isAllFilterValue(region)) return '';
  return region === '中国' ? '中国大陆' : region;
};

export const parseDoubanYear = (year?: string): number | null => {
  const match = String(year ?? '').match(/\d{4}/);
  return match ? parseInt(match[0], 10) : null;
};

export interface DoubanRecommendBase {
  kind: 'tv' | 'movie';
  category: string;
  format: string;
  label: string;
}

// 不同页面类型映射到豆瓣 recommend 的固定参数
export const getDoubanRecommendBase = (
  contentType: DoubanContentType,
  filters: DoubanQuickFilters
): DoubanRecommendBase => {
  const type = isAllFilterValue(filters.type) ? '' : filters.type;

  switch (contentType) {
    case 'movie':
      return { kind: 'movie', category: type, format: '', label: '' };
    case 'show':
      return { kind: 'tv', category: type, format: '综艺', label: '' };
    case 'anime':
      return {
        kind: 'tv',
        category: '动画',
        format: '电视剧',
        label: type,
      };
    case 'tv':
    default:
      return { kind: 'tv', category: type, format: '电视剧', label: '' };
  }
};
