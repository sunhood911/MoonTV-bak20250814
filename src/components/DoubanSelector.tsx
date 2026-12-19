'use client';

import React from 'react';

import {
  type DoubanContentType,
  type DoubanQuickFilters,
  REGION_OPTIONS,
  TYPE_OPTIONS,
  YEAR_OPTIONS,
} from '@/lib/doubanFilters';

interface DoubanSelectorProps {
  categoryType: DoubanContentType;
  filters: DoubanQuickFilters;
  onChange: (key: keyof DoubanQuickFilters, value: string) => void;
}

const DoubanSelector: React.FC<DoubanSelectorProps> = ({
  categoryType,
  filters,
  onChange,
}) => {
  const rows: Array<{
    key: keyof DoubanQuickFilters;
    label: string;
    options: string[];
  }> = [
    { key: 'type', label: '类型', options: TYPE_OPTIONS[categoryType] },
    { key: 'region', label: '地区', options: REGION_OPTIONS[categoryType] },
    { key: 'year', label: '年代', options: YEAR_OPTIONS },
  ];

  return (
    <div className='space-y-2 sm:space-y-3'>
      {rows.map((row) => (
        <div
          key={row.key}
          className='flex items-center gap-2 sm:gap-4'
          role='group'
          aria-label={row.label}
        >
          <span className='w-9 sm:w-11 shrink-0 text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-400'>
            {row.label}
          </span>
          <div className='flex-1 min-w-0 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden'>
            <div className='flex w-max items-center gap-1.5 sm:gap-2 py-0.5'>
              {row.options.map((option) => {
                const isSelected = filters[row.key] === option;
                return (
                  <button
                    key={option}
                    type='button'
                    aria-pressed={isSelected}
                    onClick={() => onChange(row.key, option)}
                    className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 sm:px-3.5 sm:py-1.5 text-xs sm:text-sm font-medium transition-colors duration-150 ${
                      isSelected
                        ? 'border-green-500 bg-green-500 text-white'
                        : 'border-gray-200/80 bg-white/60 text-gray-700 hover:border-green-400 hover:text-green-600 dark:border-gray-700/80 dark:bg-gray-800/60 dark:text-gray-300 dark:hover:border-green-500 dark:hover:text-green-400'
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

export default DoubanSelector;
