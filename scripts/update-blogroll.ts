import { runBlogrollUpdate } from '../src/lib/blogroll/updater.ts';

const exitCode = await runBlogrollUpdate();
process.exit(exitCode);
