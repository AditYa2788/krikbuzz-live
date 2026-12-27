import type { Score, Summary } from '../types';
import { Empty } from './ui';

const cell = 'px-2 py-2 text-right tabular-nums';

export function Scorecard({ score, summaries }: { score: Score | null; summaries: Summary[] }) {
  if (!score) return <Empty>The scorecard appears once the match loads.</Empty>;
  return (
    <div className="space-y-6">
      {[...score.inningsCards].reverse().map((card) => (
        <section key={card.innings} aria-label={`${card.battingTeam} innings`}>
          <h3 className="flex justify-between font-bold"><span>{card.battingTeam}</span><span className="tabular-nums">{card.runs}/{card.wickets} ({card.overs})</span></h3>
          {card.batters.length === 0 ? <Empty>This innings is about to start.</Empty> : (
            <>
              <table className="mt-1 w-full text-sm">
                <thead className="border-b border-line text-soft"><tr><th scope="col" className="py-2 text-left">Batter</th>{['R', 'B', '4s', '6s'].map((h) => <th key={h} scope="col" className={cell}>{h}</th>)}</tr></thead>
                <tbody>{card.batters.map((b) => (
                  <tr key={b.name} className="border-b border-line/60"><th scope="row" className="py-2 text-left font-normal">{b.name}{!b.out && <span className="font-bold text-notout"> not out</span>}</th><td className={`${cell} font-bold`}>{b.runs}</td><td className={cell}>{b.balls}</td><td className={cell}>{b.fours}</td><td className={cell}>{b.sixes}</td></tr>
                ))}</tbody>
              </table>
              <p className="my-3 flex justify-between rounded bg-line/50 px-3 py-2 text-sm font-bold"><span>Extras</span> <span className="tabular-nums">{card.extras}</span></p>
              <table className="w-full text-sm">
                <thead className="border-b border-line text-soft"><tr><th scope="col" className="py-2 text-left">Bowler</th>{['O', 'R', 'W'].map((h) => <th key={h} scope="col" className={cell}>{h}</th>)}</tr></thead>
                <tbody>{card.bowlers.map((b) => (
                  <tr key={b.name} className="border-b border-line/60"><th scope="row" className="py-2 text-left font-normal">{b.name}</th><td className={cell}>{b.overs}</td><td className={cell}>{b.runs}</td><td className={`${cell} font-bold`}>{b.wickets}</td></tr>
                ))}</tbody>
              </table>
            </>
          )}
        </section>
      ))}
      <section aria-labelledby="summary-title">
        <h3 id="summary-title" className="font-bold">Innings summaries</h3>
        {summaries.length === 0 && <Empty>A summary appears here when an innings ends.</Empty>}
        {summaries.map((item) => (
          <article key={`${item.cycle}-${item.innings}`} className="mt-2 rounded border border-line bg-paper p-3 text-sm">
            <h4 className="font-semibold">{item.battingTeam}, innings {item.innings}</h4>
            <p className="mt-1">{item.summary}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">{item.highlights.map((text) => <li key={text}>{text}</li>)}</ul>
          </article>
        ))}
      </section>
    </div>
  );
}
