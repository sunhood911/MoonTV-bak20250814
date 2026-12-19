import { NextResponse } from 'next/server';

import { getAvailableApiSites } from '@/lib/config';
import {
  type SourceCategoryType,
  fetchSourceCategoryResults,
} from '@/lib/sourceCategories';

export const runtime = 'edge';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type');
  const pageParam = Number.parseInt(searchParams.get('page') || '1', 10);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;

  if (type !== 'short' && type !== 'ai') {
    return NextResponse.json({ error: '无效的分类' }, { status: 400 });
  }

  try {
    const sites = await getAvailableApiSites();
    const results = await fetchSourceCategoryResults(
      sites,
      type as SourceCategoryType,
      page
    );
    return NextResponse.json({
      results,
      page,
      hasMore: results.length > 0,
    });
  } catch {
    return NextResponse.json({ error: '获取分类内容失败' }, { status: 500 });
  }
}
