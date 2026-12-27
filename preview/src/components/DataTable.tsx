import { CaretDownIcon, CaretUpIcon, MagnifyingGlassIcon, XIcon } from '@phosphor-icons/react';
import { ToggleGroup } from 'radix-ui';
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatNumber } from '../lib/format';
import { sortRows, type SortDirection, type SortValue } from '../lib/sort';

export interface Column<Row> {
  key: string;
  header: string;
  numeric?: boolean;
  sortValue: (row: Row) => SortValue;
  render: (row: Row) => ReactNode;
}

export function numberColumn<Row>(
  key: string,
  header: string,
  value: (row: Row) => number | undefined,
  decimals = 0,
): Column<Row> {
  return { key, header, numeric: true, sortValue: value, render: (row) => formatNumber(value(row), decimals) };
}

interface DataTableProps<Row> {
  /** Plural name of the rows, such as "rides". */
  noun: string;
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  /** Lowercase text that the search field matches against. */
  searchText: (row: Row) => string;
  /** Optional toggle that narrows the rows. */
  filter?: { label: string; test: (row: Row) => boolean };
  selectedKey: string | null;
  onSelect: (key: string) => void;
}

/** The first column labels the row and holds its select button. */
export function DataTable<Row>(props: DataTableProps<Row>) {
  const { noun, columns, rows, rowKey, searchText, filter, selectedKey, onSelect } = props;
  const searchId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [filtering, setFiltering] = useState(false);
  const [sort, setSort] = useState<{ key: string; direction: SortDirection } | null>(null);

  const filterCount = useMemo(() => (filter ? rows.filter(filter.test).length : 0), [filter, rows]);

  const visible = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter((row) => {
      if (filtering && filter && !filter.test(row)) return false;
      if (words.length === 0) return true;
      const text = searchText(row);
      return words.every((word) => text.includes(word));
    });
  }, [filter, filtering, query, rows, searchText]);

  const sorted = useMemo(() => {
    const column = columns.find((candidate) => candidate.key === sort?.key);
    return sort && column ? sortRows(visible, column.sortValue, sort.direction) : visible;
  }, [columns, visible, sort]);

  const showAll = () => {
    setQuery('');
    setFiltering(false);
  };
  const caption = visible.length === rows.length ? `${rows.length} ${noun}` : `${visible.length} of ${rows.length} ${noun}`;

  const toggleSort = (key: string) =>
    setSort((current) => ({
      key,
      direction: current?.key === key && current.direction === 'ascending' ? 'descending' : 'ascending',
    }));

  return (
    <>
      <form className="toolbar" role="search" onSubmit={(event) => event.preventDefault()}>
        <div className="search">
          <MagnifyingGlassIcon />
          <label htmlFor={searchId} className="visually-hidden">Search {noun}</label>
          <input ref={searchRef} id={searchId} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder={`Search ${noun}`} spellCheck={false} autoComplete="off" data-1p-ignore data-lpignore="true" />
          {query && (
            <button type="button" className="icon-button" aria-label="Clear search" onClick={() => { searchRef.current?.focus(); setQuery(''); }}><XIcon /></button>
          )}
        </div>
        {filter && filterCount > 0 && (
          <ToggleGroup.Root type="single" className="segments" aria-label={`Filter ${noun}`} value={filtering ? 'filter' : 'all'}
            onValueChange={(next) => next && setFiltering(next === 'filter')}>
            <ToggleGroup.Item value="all">All</ToggleGroup.Item>
            <ToggleGroup.Item value="filter">{filter.label} <span className="muted">{filterCount}</span></ToggleGroup.Item>
          </ToggleGroup.Root>
        )}
        <p className="muted toolbar-count" role="status">{caption}</p>
      </form>
      <div className="table-scroll" role="region" aria-label={caption} tabIndex={0}>
        <table>
          <caption className="visually-hidden">{caption}. Column headers sort the table.</caption>
          <thead>
            <tr>
              {columns.map((column) => {
                const direction = sort?.key === column.key ? sort.direction : undefined;
                return (
                  <th key={column.key} scope="col" aria-sort={direction} className={column.numeric ? 'numeric' : undefined}>
                    <button type="button" onClick={() => toggleSort(column.key)}>
                      {column.header}
                      <span className="sort-mark" aria-hidden="true">
                        {direction === 'ascending' && <CaretUpIcon weight="bold" />}
                        {direction === 'descending' && <CaretDownIcon weight="bold" />}
                      </span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => {
              const key = rowKey(row);
              const selected = key === selectedKey;
              return (
                <tr key={key} data-selected={selected || undefined} onClick={() => onSelect(key)}>
                  {columns.map((column, index) =>
                    index === 0 ? (
                      <th key={column.key} scope="row">
                        <button type="button" className="row-select" aria-current={selected || undefined}>
                          {column.render(row)}
                        </button>
                      </th>
                    ) : (
                      <td key={column.key} className={column.numeric ? 'numeric' : undefined}>
                        {column.render(row)}
                      </td>
                    ),
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {sorted.length === 0 && (
          <p className="no-match">
            No {noun} match. <button type="button" className="button" onClick={showAll}>Show all {rows.length}</button>
          </p>
        )}
      </div>
    </>
  );
}
