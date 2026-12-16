/* eslint-disable @typescript-eslint/no-explicit-any,no-console */
import he from 'he';
import Hls from 'hls.js';

export type DoubanImageProxyType =
  | 'direct'
  | 'server'
  | 'img3'
  | 'cmliussss-cdn-tencent'
  | 'cmliussss-cdn-ali'
  | 'custom';

// 豆瓣图片加载失败时的兜底顺序（按配置的主代理优先，其余依次尝试）
const DOUBAN_IMAGE_FALLBACK_TYPES: DoubanImageProxyType[] = [
  'direct',
  'server',
  'img3',
  'cmliussss-cdn-tencent',
  'cmliussss-cdn-ali',
];

function isDoubanImageUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url, 'https://www.douban.com');
    const host = hostname.toLowerCase();
    return host === 'doubanio.com' || host.endsWith('.doubanio.com');
  } catch {
    return url.includes('doubanio.com');
  }
}

function normalizeDoubanImageUrl(originalUrl: string): string {
  let url = originalUrl.trim();
  if (url.startsWith('//')) {
    url = `https:${url}`;
  }
  // 豆瓣图床支持 HTTPS，避免被浏览器按混合内容拦截
  if (isDoubanImageUrl(url) && url.startsWith('http://')) {
    url = url.replace(/^http:\/\//i, 'https://');
  }
  return url;
}

function getDoubanImageProxyConfig(): {
  proxyType: DoubanImageProxyType;
  proxyUrl: string;
} {
  // 服务端渲染阶段没有 localStorage，直接返回直连
  if (typeof window === 'undefined') {
    return { proxyType: 'direct', proxyUrl: '' };
  }

  try {
    const doubanImageProxyType =
      (localStorage.getItem('doubanImageProxyType') ||
        (window as any).RUNTIME_CONFIG?.DOUBAN_IMAGE_PROXY_TYPE ||
        'direct') as DoubanImageProxyType;
    const doubanImageProxy =
      localStorage.getItem('doubanImageProxyUrl') ||
      (window as any).RUNTIME_CONFIG?.DOUBAN_IMAGE_PROXY ||
      '';
    return {
      proxyType: doubanImageProxyType,
      proxyUrl: doubanImageProxy,
    };
  } catch {
    return { proxyType: 'direct', proxyUrl: '' };
  }
}

function buildDoubanImageUrl(
  originalUrl: string,
  proxyType: DoubanImageProxyType,
  proxyUrl = ''
): string {
  const url = normalizeDoubanImageUrl(originalUrl);
  switch (proxyType) {
    case 'server':
      return `/api/image-proxy?url=${encodeURIComponent(url)}`;
    case 'img3':
      return url.replace(/img\d+\.doubanio\.com/gi, 'img3.doubanio.com');
    case 'cmliussss-cdn-tencent':
      return url.replace(
        /img\d+\.doubanio\.com/gi,
        'img.doubanio.cmliussss.net'
      );
    case 'cmliussss-cdn-ali':
      return url.replace(
        /img\d+\.doubanio\.com/gi,
        'img.doubanio.cmliussss.com'
      );
    case 'custom': {
      const base = proxyUrl.trim();
      // 自定义代理未填写地址时降级为服务器代理，避免拼出无效的相对地址
      if (!base) {
        return buildDoubanImageUrl(url, 'server');
      }
      return `${base}${encodeURIComponent(url)}`;
    }
    case 'direct':
    default:
      return url;
  }
}

/**
 * 获取图片可用的候选地址列表（按优先级排序、已去重）。
 * 组件加载失败时依次切换，直到成功或全部失败。
 */
export function getImageUrlCandidates(originalUrl: string): string[] {
  if (!originalUrl) return [];
  const url = originalUrl.trim();
  if (!url) return [];

  if (isDoubanImageUrl(url)) {
    const { proxyType, proxyUrl } = getDoubanImageProxyConfig();
    const orderedTypes: DoubanImageProxyType[] = [
      proxyType,
      ...DOUBAN_IMAGE_FALLBACK_TYPES,
    ];
    const candidates = orderedTypes.map((type) =>
      buildDoubanImageUrl(url, type, type === proxyType ? proxyUrl : '')
    );
    return Array.from(new Set(candidates.filter(Boolean)));
  }

  // 非豆瓣图片：若页面为 HTTPS 而图片为 HTTP，补充 HTTPS 作为备选
  const candidates = [url];
  if (
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    url.startsWith('http://')
  ) {
    candidates.push(url.replace(/^http:\/\//i, 'https://'));
  }
  return Array.from(new Set(candidates));
}

/**
 * 处理图片 URL，如果设置了图片代理则使用代理
 */
export function processImageUrl(originalUrl: string): string {
  if (!originalUrl) return originalUrl;
  return getImageUrlCandidates(originalUrl)[0] || originalUrl;
}

/**
 * 从m3u8地址获取视频质量等级和网络信息
 * @param m3u8Url m3u8播放列表的URL
 * @returns Promise<{quality: string, loadSpeed: string, pingTime: number}> 视频质量等级和网络信息
 */
export async function getVideoResolutionFromM3u8(m3u8Url: string): Promise<{
  quality: string; // 如720p、1080p等
  loadSpeed: string; // 自动转换为KB/s或MB/s
  pingTime: number; // 网络延迟（毫秒）
}> {
  try {
    // 直接使用m3u8 URL作为视频源，避免CORS问题
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.muted = true;
      video.preload = 'metadata';

      // 测量网络延迟（ping时间） - 使用m3u8 URL而不是ts文件
      const pingStart = performance.now();
      let pingTime = 0;

      // 测量ping时间（使用m3u8 URL）
      fetch(m3u8Url, { method: 'HEAD', mode: 'no-cors' })
        .then(() => {
          pingTime = performance.now() - pingStart;
        })
        .catch(() => {
          pingTime = performance.now() - pingStart; // 记录到失败为止的时间
        });

      // 固定使用hls.js加载
      const hls = new Hls();

      // 设置超时处理
      const timeout = setTimeout(() => {
        hls.destroy();
        video.remove();
        reject(new Error('Timeout loading video metadata'));
      }, 4000);

      video.onerror = () => {
        clearTimeout(timeout);
        hls.destroy();
        video.remove();
        reject(new Error('Failed to load video metadata'));
      };

      let actualLoadSpeed = '未知';
      let hasSpeedCalculated = false;
      let hasMetadataLoaded = false;

      let fragmentStartTime = 0;

      // 检查是否可以返回结果
      const checkAndResolve = () => {
        if (
          hasMetadataLoaded &&
          (hasSpeedCalculated || actualLoadSpeed !== '未知')
        ) {
          clearTimeout(timeout);
          const width = video.videoWidth;
          if (width && width > 0) {
            hls.destroy();
            video.remove();

            // 根据视频宽度判断视频质量等级，使用经典分辨率的宽度作为分割点
            const quality =
              width >= 3840
                ? '4K' // 4K: 3840x2160
                : width >= 2560
                ? '2K' // 2K: 2560x1440
                : width >= 1920
                ? '1080p' // 1080p: 1920x1080
                : width >= 1280
                ? '720p' // 720p: 1280x720
                : width >= 854
                ? '480p'
                : 'SD'; // 480p: 854x480

            resolve({
              quality,
              loadSpeed: actualLoadSpeed,
              pingTime: Math.round(pingTime),
            });
          } else {
            // webkit 无法获取尺寸，直接返回
            resolve({
              quality: '未知',
              loadSpeed: actualLoadSpeed,
              pingTime: Math.round(pingTime),
            });
          }
        }
      };

      // 监听片段加载开始
      hls.on(Hls.Events.FRAG_LOADING, () => {
        fragmentStartTime = performance.now();
      });

      // 监听片段加载完成，只需首个分片即可计算速度
      hls.on(Hls.Events.FRAG_LOADED, (event: any, data: any) => {
        if (
          fragmentStartTime > 0 &&
          data &&
          data.payload &&
          !hasSpeedCalculated
        ) {
          const loadTime = performance.now() - fragmentStartTime;
          const size = data.payload.byteLength || 0;

          if (loadTime > 0 && size > 0) {
            const speedKBps = size / 1024 / (loadTime / 1000);

            // 立即计算速度，无需等待更多分片
            const avgSpeedKBps = speedKBps;

            if (avgSpeedKBps >= 1024) {
              actualLoadSpeed = `${(avgSpeedKBps / 1024).toFixed(1)} MB/s`;
            } else {
              actualLoadSpeed = `${avgSpeedKBps.toFixed(1)} KB/s`;
            }
            hasSpeedCalculated = true;
            checkAndResolve(); // 尝试返回结果
          }
        }
      });

      hls.loadSource(m3u8Url);
      hls.attachMedia(video);

      // 监听hls.js错误
      hls.on(Hls.Events.ERROR, (event: any, data: any) => {
        console.error('HLS错误:', data);
        if (data.fatal) {
          clearTimeout(timeout);
          hls.destroy();
          video.remove();
          reject(new Error(`HLS播放失败: ${data.type}`));
        }
      });

      // 监听视频元数据加载完成
      video.onloadedmetadata = () => {
        hasMetadataLoaded = true;
        checkAndResolve(); // 尝试返回结果
      };
    });
  } catch (error) {
    throw new Error(
      `Error getting video resolution: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

export function cleanHtmlTags(text: string): string {
  if (!text) return '';

  const cleanedText = text
    .replace(/<[^>]+>/g, '\n') // 将 HTML 标签替换为换行
    .replace(/\n+/g, '\n') // 将多个连续换行合并为一个
    .replace(/[ \t]+/g, ' ') // 将多个连续空格和制表符合并为一个空格，但保留换行符
    .replace(/^\n+|\n+$/g, '') // 去掉首尾换行
    .trim(); // 去掉首尾空格

  // 使用 he 库解码 HTML 实体
  return he.decode(cleanedText);
}
