// Z31 integration entry; original entry remains available in the pinned Git history.
import {startupStatus} from './z31/startupStatus.js';
startupStatus.stage('Loading cockpit and scene…');
import('./z31/main.js').catch(error=>startupStatus.fail(error));
