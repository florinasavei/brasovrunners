#!/bin/sh
# What Azure App Service runs to start the copy of the site (DECISIONS.md §1127, docs/AZURE.md Part 3), packed beside the built site by
# .github/workflows/azure-site.yml: `sh /home/site/wwwroot/start.sh`.
#
# /home is network storage, slow for the site's thousands of small files, so the packed site is opened on the instance's own disk and
# runs from there. Its page cache is written there too, so every start begins with an empty one: no page kept by the previous release,
# or before a restart that lost the word of what had expired, is ever served.
set -e
rm -rf /tmp/site
mkdir -p /tmp/site
tar -xzf /home/site/wwwroot/site.tgz -C /tmp/site
cd /tmp/site
# Next's server listens on the name in HOSTNAME, and a container's own is its id. A connection is kept for 65 seconds, longer than Azure's
# front goes on using one it has open. And the allocator keeps two pools of memory instead of eight for each processor: what a picture was
# drawn in is given back to the next one, or six pictures leave a small server full (DECISIONS.md §1129).
export HOSTNAME=0.0.0.0 KEEP_ALIVE_TIMEOUT=65000 MALLOC_ARENA_MAX=2
exec node server.js
