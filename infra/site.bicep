// The site on its server, and the one identity that may send it a release: GitHub's, with no password (docs/AZURE.md Part 3, SETUP.md § 51).
// NEVER list `appSettings` here: Azure would replace the site's whole list with it, and the site's keys live there.
param name string
param club string
param environment string
param location string
param serverId string
param readerId string
param githubSubject string
param deployRight string?
param tags object

resource site 'Microsoft.Web/sites@2025-03-01' = {
  name: name
  location: location
  kind: 'app,linux'
  tags: tags
  identity: empty(readerId) ? null : { type: 'UserAssigned', userAssignedIdentities: { '${readerId}': {} } }
  properties: {
    serverFarmId: serverId
    reserved: true
    httpsOnly: true
    clientAffinityEnabled: false // Azure's own cookie, which the privacy notice says does not exist
    siteConfig: {
      linuxFxVersion: 'NODE|26'
      appCommandLine: 'sh /home/site/wwwroot/start.sh'
      alwaysOn: true
      http20Enabled: true
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      healthCheckPath: '/api/build-id' // not /api/health, which says no for reasons a new server cures nothing of
    }
  }

  // No password can send files to it.
  resource scm 'basicPublishingCredentialsPolicies' = { name: 'scm', properties: { allow: false } }
  resource ftp 'basicPublishingCredentialsPolicies' = { name: 'ftp', dependsOn: [scm], properties: { allow: false } } // Azure refuses two changes of one site at once

  // What the live site writes to its console, on its own disk and free, so that an error can be read the day after (§1155). One day and no
  // longer: a failed query can print what somebody typed, and the privacy notice says the hosting's log is kept a day at most.
  resource console 'config' = if (environment == 'production') {
    name: 'logs'
    dependsOn: [ftp]
    properties: { httpLogs: { fileSystem: { enabled: true, retentionInDays: 1, retentionInMb: 35 } } }
  }
}

resource deployer 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' = {
  name: 'id-${club}-${environment}-deploy'
  location: 'northeurope'
  tags: tags
  properties: { isolationScope: 'None' }

  resource github 'federatedIdentityCredentials' = {
    name: 'github'
    properties: {
      issuer: 'https://token.actions.githubusercontent.com'
      audiences: ['api://AzureADTokenExchange']
      subject: '${githubSubject}:environment:azure-${environment}'
    }
  }
}

var websiteContributor = 'de139f84-1756-47ae-9be6-808fbbe84772'
resource mayDeploy 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: deployRight ?? guid(site.id, deployer.id, websiteContributor)
  scope: site
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', websiteContributor)
    principalId: deployer.properties.principalId
    principalType: 'ServicePrincipal'
  }
}
