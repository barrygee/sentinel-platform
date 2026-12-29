/**
 * Builds every remote the app is made of (its sections, and the SDR Manager
 * packages it uses) into the web build's `remotes/<id>/`.
 *
 * `npm run build` in frontend/vue runs it after building the shell, which
 * empties the folder first. Which remotes there are comes from the app's
 * `sentinel-app.json` (platform/web/config/appLayout.ts).
 *
 * Each is built in a process of its own: the federation plugin keeps state per
 * process, so two builds in one could mix.
 */
import { execSync } from 'node:child_process';
import { readAppLayout } from '../platform/web/config/appLayout.ts';

const { remotes, spaDistDirectory } = readAppLayout();
console.log(
    `Building ${remotes.length} remotes into ${spaDistDirectory}: ` +
        (remotes.map((remote) => remote.id).join(', ') || 'none'),
);
for (const remote of remotes) {
    execSync('npm run build', { cwd: remote.packageDirectory, stdio: 'inherit' });
}
