// One whole environment of the site on Azure: its group, its server, the site, its database, GitHub's way in, its alerts and its visit counter.
// `yarn infra check <environment>` says what would change; `yarn infra apply <environment>` makes it so. A new copy is a new parameter file:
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

@description('Names that were given before this file existed. A new copy leaves it empty.')
param before { deployRight: string?, visitsRight: string?, databaseDoor: string? } = {}

var club = loadJsonContent('../club/club.json', 'slug')
var tags = tagsOf(environment)
var serverGroup = ownServer ? environment : 'shared'

func tagsOf(environment string) object => {
  app: loadJsonContent('../club/club.json', 'slug')
  env: environment
  'funded-by': 'azure-grant'
  'managed-by': 'bicep'
}

// The place of a group is only where its own record is kept, and can never change.
resource group 'Microsoft.Resources/resourceGroups@2025-04-01' = {
  name: 'rg-${club}-${environment}'
  location: 'germanywestcentral'
  tags: tags
}

module server 'server.bicep' = {
  scope: resourceGroup('rg-${club}-${serverGroup}')
  dependsOn: [group]
  params: {
    name: ownServer ? 'asp-${club}-${environment}-${location}' : 'asp-${club}-${location}'
    location: location
    size: serverSize
    tags: tagsOf(serverGroup)
  }
}

module counter 'visits.bicep' = if (visits) {
  scope: group
  params: {
    club: club
    environment: environment
    readerRight: before.?visitsRight
    tags: tags
  }
}

module site 'site.bicep' = {
  scope: group
  params: {
    club: club
    environment: environment
    location: location
    serverId: server.outputs.id
    readerId: visits ? counter!.outputs.readerId : ''
    githubSubject: githubSubject
    deployRight: before.?deployRight
    tags: tags
  }
}

module database 'database.bicep' = {
  scope: group
  params: {
    club: club
    environment: environment
    location: databaseLocation
    password: databasePassword
    door: before.?databaseDoor
    tags: tags
  }
}

module watch 'alerts.bicep' = if (alerts) {
  scope: group
  params: {
    club: club
    siteId: site.outputs.id
    serverId: server.outputs.id
    databaseId: database.outputs.id
    tags: tags
  }
}

output site string = site.outputs.address
output database string = database.outputs.address
output domainProof string = site.outputs.domainProof
output githubClient string = site.outputs.githubClient
