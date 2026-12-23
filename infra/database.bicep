// The site's PostgreSQL server. The site's own role and database are not here: Azure can make a database, but not one that sorts by `C.UTF-8`
// from PostgreSQL's own rules, so scripts/infra.mjs makes them with SQL the first time.
param club string
param environment string
param location string
@secure()
param password string
param door string?
param tags object

resource server 'Microsoft.DBforPostgreSQL/flexibleServers@2025-08-01' = {
  name: 'psql-${club}-${environment}-${location}'
  location: location
  tags: tags
  sku: { name: 'Standard_B1ms', tier: 'Burstable' }
  properties: {
    version: '18'
    administratorLogin: '${toLower(loadJsonContent('../club/club.json', 'shortName'))}admin'
    administratorLoginPassword: this.exists() || empty(password) ? null : password // whatever is sent becomes the password: a server that exists is sent none
    storage: { storageSizeGB: 32, autoGrow: 'Enabled' } // it grows by itself, at a cost, and can never be made smaller: once it has grown, its new size goes here
    backup: { backupRetentionDays: 14, geoRedundantBackup: 'Disabled' } // 14 days: the privacy notice says how long a copy outlives a deletion
    highAvailability: { mode: 'Disabled' }
    network: { publicNetworkAccess: 'Enabled' }
    authConfig: { passwordAuth: 'Enabled', activeDirectoryAuth: 'Disabled' }
  }

  // Open to every address, as Neon was: GitHub's machines have no address of their own. TLS and passwords of 40 letters guard it.
  resource everybody 'firewallRules' = {
    name: door ?? 'everybody'
    properties: { startIpAddress: '0.0.0.0', endIpAddress: '255.255.255.255' }
  }
}

output id string = server.id
output address string = server.properties.fullyQualifiedDomainName
