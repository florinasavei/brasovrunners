// The small Linux server the site runs on.
param name string
param location string
param size string
param tags object

resource server 'Microsoft.Web/serverfarms@2025-03-01' = {
  name: name
  location: location
  kind: 'linux'
  tags: tags
  sku: { name: size, capacity: 1 }
  properties: { reserved: true } // «reserved» is how Azure says Linux
}

output id string = server.id
