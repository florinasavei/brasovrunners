// One whole environment of the site on Azure: its group, its server, the site, its database, GitHub's way in, its alerts and its visit counter.
// `yarn infra <environment>` says what would change; with `--apply` it makes it so. A new copy is a new parameter file:
// infra/README.md. No secret is written here: the database's first password comes from the environment, the site's own settings are sent apart.
targetScope = 'subscription'

@description('The environment, a word that goes into every name: qa, production, or a new copy\'s own.')
@minLength(2)
@maxLength(10)
param environment string

@description('Where the site runs. Warsaw is the nearest place that gives this subscription a small server (docs/AZURE.md Part 3).')
param location string = 'polandcentral'

@description('Where the database runs: beside the site, or each question of a page crosses Europe.')
param databaseLocation string = location

@description('A server of its own, about 12 euro a month. False: on the one the environments share, which holds one site, not two.')
param ownServer bool = true

@description('The size of the server. B1 is the club\'s ordinary day; P0v3 for the day a race opens, about 2 euro a day (docs/AZURE.md Part 3).')
param serverSize string = 'B1'

@description('The word before «:environment:» in what GitHub signs for this repository: gh api repos/<owner>/<repository>/actions/oidc/customization/sub.')
param githubSubject string = loadJsonContent('../club/infra.json', 'githubSubject')

@description('The password of the database server\'s administrator, only when the server is first made: scripts/infra.mjs gives it, and a server that exists keeps the one it has.')
@secure()
param databasePassword string = ''

@description('Emails when the site or its database stops, fails or fills up.')
param alerts bool = false

@description('The visit counter behind «SEO» → «Vizitatori», and who may read it.')
param visits bool = false

@description('Where the site keeps its pictures, in place of Cloudflare (SETUP.md § 53). Needs visits: the site writes there as that identity.')
param pictures bool = false

@description('The club\'s private photographs, the files as they came, for the site\'s Administrators alone (SETUP.md § 54). Needs visits, as above.')
param privatePhotos bool = false

@description('Names that were given before this file existed. A new copy leaves it empty.')
param before { deployRight: string?, visitsRight: string?, databaseDoor: string? } = {}

var club = loadJsonContent('../club/club.json', 'slug')
var tags = tagsOf(environment)

// Every name once, and the ids that point from one part to another made from the names: a dry run cannot compare what Azure works out only while it runs.
var home = 'rg-${club}-${environment}'
var serverHome = ownServer ? environment : 'shared'
var names = {
  server: ownServer ? 'asp-${club}-${environment}-${location}' : 'asp-${club}-${location}'
  site: 'app-${club}-${environment}'
  database: 'psql-${club}-${environment}-${databaseLocation}'
  reader: 'id-${club}-${environment}-visits'
}
var serverId = resourceId(subscription().subscriptionId, 'rg-${club}-${serverHome}', 'Microsoft.Web/serverfarms', names.server)
var siteId = resourceId(subscription().subscriptionId, home, 'Microsoft.Web/sites', names.site)
var databaseId = resourceId(subscription().subscriptionId, home, 'Microsoft.DBforPostgreSQL/flexibleServers', names.database)
var readerId = resourceId(subscription().subscriptionId, home, 'Microsoft.ManagedIdentity/userAssignedIdentities', names.reader)

func tagsOf(environment string) object => {
  app: loadJsonContent('../club/club.json', 'slug')
  env: environment
  'funded-by': 'azure-grant'
  'managed-by': 'bicep'
}

// The place of a group is only where its own record is kept, and can never change.
resource group 'Microsoft.Resources/resourceGroups@2025-04-01' = {
  name: home
  location: 'germanywestcentral'
  tags: tags
}

module server 'server.bicep' = {
  scope: resourceGroup('rg-${club}-${serverHome}')
  dependsOn: [group]
  params: {
    name: names.server
    location: location
    size: serverSize
    tags: tagsOf(serverHome)
  }
}

module counter 'visits.bicep' = if (visits) {
  scope: group
  params: {
    club: club
    environment: environment
    readerName: names.reader
    readerRight: before.?visitsRight
    tags: tags
  }
}

module store 'pictures.bicep' = if (pictures && visits) {
  scope: group
  dependsOn: [counter]
  params: {
    club: club
    environment: environment
    location: location
    writerName: names.reader
    tags: tags
  }
}

module archive 'pictures.bicep' = if (privatePhotos && visits) {
  scope: group
  dependsOn: [counter]
  params: {
    club: club
    environment: environment
    location: location
    writerName: names.reader
    private: true
    tags: tags
  }
}

module site 'site.bicep' = {
  scope: group
  dependsOn: [server, counter]
  params: {
    name: names.site
    club: club
    environment: environment
    location: location
    serverId: serverId
    readerId: visits ? readerId : ''
    githubSubject: githubSubject
    deployRight: before.?deployRight
    tags: tags
  }
}

module database 'database.bicep' = {
  scope: group
  params: {
    name: names.database
    location: databaseLocation
    password: databasePassword
    door: before.?databaseDoor
    tags: tags
  }
}

module watch 'alerts.bicep' = if (alerts) {
  scope: group
  dependsOn: [server, site, database]
  params: {
    club: club
    siteId: siteId
    serverId: serverId
    databaseId: databaseId
    tags: tags
  }
}

// The page draws the visits too, so it is made only where they are counted.
module overview 'overview.bicep' = if (visits) {
  scope: group
  dependsOn: [counter]
  params: {
    club: club
    environment: environment
    siteId: siteId
    serverId: serverId
    databaseId: databaseId
    tags: tags
  }
}
