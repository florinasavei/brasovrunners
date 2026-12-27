// The second place for pictures (SETUP.md § 53): one container whose files anybody may open and nobody may list, and in which only the site writes,
// as the identity it already carries. Paid from the club's credit: about 2 cents a gigabyte a month, and nothing while it is empty.
param club string
param environment string
param location string
param writerName string
param tags object

resource writer 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' existing = { name: writerName }

resource account 'Microsoft.Storage/storageAccounts@2024-01-01' = {
  name: take('st${replace(club, '-', '')}${uniqueString(resourceGroup().id, environment)}', 24) // one name in all of Azure, 24 letters at most
  location: location
  tags: tags
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    accessTier: 'Hot'
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowBlobPublicAccess: true // the pictures are the site's public ones
    allowSharedKeyAccess: false // no key opens it: only an identity with a right
  }

  resource blobs 'blobServices' = {
    name: 'default'
    properties: {
      deleteRetentionPolicy: { enabled: false } // a picture that is deleted is deleted
      containerDeleteRetentionPolicy: { enabled: false }
    }

    resource pictures 'containers' = {
      name: 'pictures'
      properties: { publicAccess: 'Blob' } // each file by its address; the list stays closed
    }
  }
}

var blobContributor = 'ba92f5b4-2d11-453d-a403-e96b0029c9fe'
resource mayWrite 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(account::blobs::pictures.id, writer.id, blobContributor)
  scope: account::blobs::pictures
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', blobContributor)
    principalId: writer.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

@description('What goes into the site\'s AZURE_PICTURES_BASE_URL.')
output base string = '${account.properties.primaryEndpoints.blob}pictures'
