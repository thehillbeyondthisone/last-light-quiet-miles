// Z31 integration entry; original entry remains available in the pinned Git history.
import {startupStatus} from './z31/startupStatus.js';
import {showDestination} from './z31/nightMenu.js';
import {setupTitleTheme} from './z31/titleTheme.js';
showDestination();
setupTitleTheme();
startupStatus.stage('Loading the drive…',1);
import('./z31/main.js').catch(error=>startupStatus.fail(error));
