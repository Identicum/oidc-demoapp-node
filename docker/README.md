# oidc-demoapp-node with Docker

How to build and run the [OpenID Connect demo app](../README.md) as a container.

> The image is affected by the startup issue described in the [main README](../README.md).

## Build

```sh
git clone https://github.com/Identicum/oidc-demoapp-node.git
cd oidc-demoapp-node/docker
docker build -t identicum/oidc-demoapp-node .
```

The build clones `master` from GitHub, so local changes are not included in the image.

## Configure

The image has no configuration file. Get the [sample `.env`](../source/.env) and edit it for your environment; the variables are described in the [main README](../README.md#configure).

## Run

Mount your `.env` file and publish the port set in `server_port` (`3000` in the sample file):

```sh
docker run -p 80:3000 -v $(pwd)/.env:/usr/src/app/.env:ro identicum/oidc-demoapp-node
```

`app_uri` must match the published address: `http://<hostname>` in this example.
