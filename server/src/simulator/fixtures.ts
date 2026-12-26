export interface Team { name: string; players: string[] }
export interface Fixture { title: string; battingFirst: Team; battingSecond: Team }

// Players are in batting order. The last five bowl.
const team = (name: string, players: string): Team => ({ name, players: players.split(', ') });

const india = team('India', 'Rohit Sharma, Shubman Gill, Virat Kohli, Suryakumar Yadav, Rishabh Pant, KL Rahul, Hardik Pandya, Ravindra Jadeja, Kuldeep Yadav, Mohammed Siraj, Jasprit Bumrah');
const opponents = [
  team('Australia', 'Travis Head, Mitchell Marsh, Steve Smith, Marnus Labuschagne, Josh Inglis, Tim David, Glenn Maxwell, Pat Cummins, Mitchell Starc, Adam Zampa, Josh Hazlewood'),
  team('England', 'Phil Salt, Ben Duckett, Joe Root, Harry Brook, Jos Buttler, Jacob Bethell, Liam Livingstone, Sam Curran, Jofra Archer, Adil Rashid, Mark Wood'),
  team('New Zealand', 'Devon Conway, Rachin Ravindra, Kane Williamson, Daryl Mitchell, Tom Latham, Mark Chapman, Glenn Phillips, Mitchell Santner, Tim Southee, Lockie Ferguson, Trent Boult'),
];

/** The cycle number alone decides the teams, so a restarted simulator picks the same ones. */
export function fixtureFor(cycle: number): Fixture {
  const opponent = opponents[(cycle - 1) % opponents.length]!;
  const indiaFirst = cycle % 2 === 1;
  return {
    title: `India vs ${opponent.name}`,
    battingFirst: indiaFirst ? india : opponent,
    battingSecond: indiaFirst ? opponent : india,
  };
}
