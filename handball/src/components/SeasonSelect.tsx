import type { Data } from '../lib/data';
import { useSeason } from '../lib/data';

export function SeasonSelect({ data, allowAll = true }: { data: Data; allowAll?: boolean }) {
  const { seasonId, setSeason } = useSeason(data);
  return (
    <select className="input w-auto py-2 pr-8 font-semibold" value={seasonId} onChange={(e) => setSeason(e.target.value)} aria-label="Saison wählen">
      {data.season.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
      {allowAll && <option value="all">Alle Saisons</option>}
    </select>
  );
}
