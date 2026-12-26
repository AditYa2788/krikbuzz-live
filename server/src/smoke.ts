/**
 * Loads every module of the built app and exits. The deploy script runs this in the new image
 * before it replaces the running one, so a build that cannot start never goes live.
 */
import './app.js';
import './realtime/server.js';
import './simulator/simulator.js';

console.log('smoke: all modules load');
process.exit(0);
