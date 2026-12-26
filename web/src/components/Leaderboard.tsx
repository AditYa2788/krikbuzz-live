import type { LeaderboardRow, User } from '../types';
import { Empty, Skeleton } from './ui';

export function Leaderboard({ rows, user }: { rows: LeaderboardRow[] | null; user: User | null }) {
  if (!rows) return <Skeleton rows={5} label="Loading the leaderboard" />;
  if (rows.length === 0) return <Empty>Nobody has predicted yet. Be the first on the board.</Empty>;
  return (
    <table className="w-full">
      <caption className="sr-only">Prediction leaderboard. It updates after every over.</caption>
      <thead className="border-b border-line text-sm text-soft"><tr><th scope="col" className="py-2 text-left">Rank</th><th scope="col" className="text-left">Fan</th><th scope="col" className="text-right">Points</th></tr></thead>
      <tbody>{rows.map((row) => (
        <tr key={row.userId} className={`border-b border-line/60 ${row.userId === user?.id ? 'bg-amber-100 font-bold' : ''}`}>
          <td className="w-14 py-2 tabular-nums">{row.rank}</td><td className="break-all">{row.name}{row.userId === user?.id && ' (you)'}</td><td className="text-right tabular-nums">{row.points}</td>
        </tr>
      ))}</tbody>
    </table>
  );
}
