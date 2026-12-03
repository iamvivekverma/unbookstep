/**
 * SAMPLE content for development only: the written lessons of the sample "Docker & Kubernetes Handbook"
 * (config/seed.ts). Generated from Markdown, so edit the text freely, but keep the headings and fences intact.
 */

export const DOCKER_HANDBOOK_LESSONS = [
  {
    order: 1,
    title: "Multi-stage production Dockerfiles",
    section: "Container foundations",
    description: "Shrink a Node.js image from over a gigabyte to a few dozen megabytes with multi-stage builds, layer caching and a non-root user.",
    notesMarkdown: `Most Docker images start life fat. A single-stage build ships the compiler, the test runner and every dev dependency to production, and the image grows past a gigabyte. A production image should be **small, reproducible and unprivileged**. In this lesson you build one for a Node.js service.

> [!NOTE]
> The sizes below come from a typical TypeScript API. Yours will differ, but the ratio, roughly twenty to one, is realistic.

## Why one stage is not enough

Every \`RUN\` instruction creates a layer, and layers are never really deleted. If you install build tools and remove them later in the same image, they still travel with it. A multi-stage build fixes this: you build in one image and copy only the result into a clean one.

| Single stage | Multi-stage |
| :--- | :--- |
| Ships compilers and dev dependencies | Ships only the built output |
| Often 1 GB or more | Often under 100 MB |
| Large attack surface to patch | Few packages, few vulnerabilities |

## Three rules for production images

1. **Keep build tools out.** \`tsc\`, \`gcc\` and \`node-gyp\` belong in a builder stage that is thrown away.
2. **Do not run as root.** If someone breaks out of the container, UID 0 inside it is much closer to root on the host.
3. **Order layers by how often they change.** Copy the lockfile and install dependencies *before* you copy your source, so a code change does not reinstall every package.

## The Dockerfile

~~~dockerfile title="Dockerfile"
# Stage 1: install dependencies (cached until the lockfile changes)
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# Stage 2: compile the application
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build && npm prune --omit=dev

# Stage 3: the image you actually ship
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs appuser
COPY --from=builder --chown=appuser:nodejs /app/dist ./dist
COPY --from=builder --chown=appuser:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=appuser:nodejs /app/package.json ./
USER appuser
EXPOSE 3000
CMD ["node", "dist/server.js"]
~~~

Build it and look at the size:

~~~bash
docker build -t myapp:slim .
docker images myapp
~~~

> [!TIP]
> Add a \`.dockerignore\` file with \`node_modules\`, \`.git\` and \`.env\`. The build context gets smaller, and secrets cannot be copied into a layer by accident.

## Check your work

- [ ] The final image has no \`typescript\` or \`gcc\` inside it
- [ ] \`docker run --rm myapp:slim id\` shows UID 1001, not 0
- [ ] Changing one source file does not reinstall dependencies`,
  },
  {
    order: 2,
    title: "Container networking and DNS",
    section: "Container foundations",
    description: "How containers find each other by name, why the default bridge network is a trap, and how to keep a database off the public network.",
    notesMarkdown: `Containers in a real system talk to each other all the time: an API calls a database, a worker calls a queue. Docker lets them use **names instead of IP addresses**, but only if the network is set up correctly.

## Names instead of addresses

On a **user-defined bridge network**, Docker runs a small DNS server that every container on that network uses (it appears at \`127.0.0.11\` inside the container). When your API connects to \`db:5432\`, Docker resolves \`db\` to that container's current IP address.

> [!WARNING]
> The **default** \`bridge\` network does not do this. Containers on it can only reach each other by IP address, and those addresses change on every restart. Always create your own network, or let Docker Compose create one for you.

~~~bash
docker network create backend
docker run -d --name db --network backend -e POSTGRES_PASSWORD=dev postgres:16-alpine
docker run --rm --network backend postgres:16-alpine pg_isready -h db
~~~

## A Compose file with two networks

~~~yaml title="compose.yaml"
services:
  api:
    build: .
    ports:
      - "3000:3000"
    networks: [frontend, backend]
    environment:
      DATABASE_URL: postgres://app:\${DB_PASSWORD}@db:5432/app

  db:
    image: postgres:16-alpine
    networks: [backend]
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: \${DB_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql/data

networks:
  frontend:
  backend:
    internal: true

volumes:
  pgdata:
~~~

Three details matter here:

- \`db\` joins only \`backend\`, so the public network never sees it.
- \`internal: true\` blocks all traffic between that network and the outside world, including the internet.
- Only \`api\` publishes a port. Publishing a port is what exposes a container to the host.

> [!IMPORTANT]
> Read passwords from the environment (\`\${DB_PASSWORD}\`) instead of writing them into a file you commit.

## Debugging name resolution

When one container cannot reach another, work through these in order:

1. **Are they on the same network?** \`docker inspect -f '{{json .NetworkSettings.Networks}}' api\`
2. **Does the name resolve?** \`docker exec api getent hosts db\`
3. **Is the port open?** \`docker exec api nc -zv db 5432\`

If step 2 fails, the containers are on different networks. If step 3 fails, the name is fine and the service itself is not listening yet.`,
  },
  {
    order: 3,
    title: "Volumes and persistent storage",
    section: "Container foundations",
    description: "Keep data when containers disappear: named volumes, bind mounts, tmpfs, permissions for non-root users, and backups.",
    notesMarkdown: `A container's writable layer disappears with the container. Anything a database writes there is gone the moment you remove it. **Volumes** keep data outside the container's life cycle.

## Three ways to mount storage

| Type | Where the data lives | Speed | Use it for |
| :--- | :--- | :--- | :--- |
| **Named volume** | Managed by Docker | Fast | Databases and anything that must survive |
| **Bind mount** | A folder you choose on the host | Depends on the host | Live code reloading in development |
| **tmpfs** | Memory only, never written to disk | Fastest | Secrets and scratch files |

Create a volume, use it, and prove that it outlives the container:

~~~bash
docker volume create pgdata
docker run -d --name db -e POSTGRES_PASSWORD=dev -v pgdata:/var/lib/postgresql/data postgres:16-alpine
docker rm -f db      # the container is gone...
docker volume ls     # ...the volume is still here
~~~

## Permissions with non-root containers

When a container runs as a normal user (\`USER appuser\`, UID 1001), a bind-mounted host folder often fails with \`EACCES: permission denied\`, because the folder belongs to a different user on the host. There are two fixes:

1. Give the folder to that UID: \`sudo chown -R 1001:1001 ./data\`
2. Use a **named volume** instead. Docker copies the ownership of the image's folder the first time the volume is mounted.

> [!CAUTION]
> \`docker compose down -v\` deletes your named volumes along with the containers. That is fine on a laptop and a disaster on a server that holds data you care about.

## Backups

You can archive a volume with a throwaway container:

~~~bash
docker run --rm -v pgdata:/data -v "$PWD":/backup alpine \\
  tar czf /backup/pgdata.tgz -C /data .
~~~

> [!NOTE]
> For a running database, prefer its own dump tool (for example \`pg_dump\`). Copying the files of a database while it is writing can produce a backup that does not restore.

## Check your work

- [ ] Your database data lives in a named volume
- [ ] You can delete and recreate the container without losing data
- [ ] You have restored a backup at least once, not just made one`,
  },
  {
    order: 4,
    title: "Pods, Deployments and rolling updates",
    section: "Kubernetes orchestration",
    description: "Run identical Pods, roll out a new version with no downtime, and roll back with one command.",
    notesMarkdown: `A **Pod** is the smallest thing Kubernetes runs: one or more containers that share a network address and storage. You almost never create Pods by hand. You create a **Deployment**, which keeps a set number of identical Pods running and replaces them safely when you change the image.

## A Deployment that updates without downtime

~~~yaml title="deployment.yaml"
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
spec:
  replicas: 3
  selector:
    matchLabels:
      app: api
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 1
  template:
    metadata:
      labels:
        app: api
    spec:
      containers:
        - name: api
          image: registry.example.com/api:1.4.0
          ports:
            - containerPort: 3000
          readinessProbe:
            httpGet:
              path: /healthz
              port: 3000
            initialDelaySeconds: 5
            periodSeconds: 5
~~~

With \`maxUnavailable: 0\` and \`maxSurge: 1\`, Kubernetes starts one new Pod, waits until its readiness probe passes, and only then removes an old one. The **readiness probe** is what turns a rolling update into a zero-downtime one.

## Roll out, watch, roll back

~~~bash
kubectl apply -f deployment.yaml
kubectl rollout status deployment/api
kubectl set image deployment/api api=registry.example.com/api:1.5.0
kubectl rollout undo deployment/api
~~~

> [!TIP]
> Always deploy a specific image tag such as \`1.5.0\`. With \`latest\`, two Pods can run different code and a rollback has nothing to go back to.

## Which probe does what

| Probe | The question it asks | If it fails |
| :--- | :--- | :--- |
| **Readiness** | Is this Pod ready for traffic? | The Pod is removed from the Service. It is not restarted. |
| **Liveness** | Is the process stuck? | The container is restarted. |
| **Startup** | Has the app finished starting? | The other probes wait for it. |

> [!WARNING]
> A liveness probe that checks the database can restart every Pod at once when the database is slow. Keep liveness checks about the process itself.`,
  },
  {
    order: 5,
    title: "Services and Ingress",
    section: "Kubernetes orchestration",
    description: "Give changing Pods a stable address, and route outside traffic to them through one entry point.",
    notesMarkdown: `Pods come and go, and every new Pod gets a new IP address. A **Service** gives a stable name and address in front of a changing set of Pods, chosen by label.

## A Service

~~~yaml title="service.yaml"
apiVersion: v1
kind: Service
metadata:
  name: api
spec:
  selector:
    app: api
  ports:
    - port: 80
      targetPort: 3000
~~~

Other Pods in the cluster can now reach your API at \`http://api\`. The Service sends each request to one of the Pods that match \`app: api\` **and** are ready.

## Choosing a Service type

| Type | Reachable from | Typical use |
| :--- | :--- | :--- |
| **ClusterIP** (default) | Inside the cluster only | Service-to-service calls |
| **NodePort** | Every node's IP, on a high port | Quick tests, on-premise setups |
| **LoadBalancer** | The internet, through your cloud's load balancer | One public service |

## Ingress: one front door for many Services

A LoadBalancer per Service gets expensive fast. An **Ingress** routes many hostnames and paths through one entry point and can end TLS for you.

~~~yaml title="ingress.yaml"
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: web
spec:
  ingressClassName: nginx
  tls:
    - hosts: [example.com]
      secretName: example-com-tls
  rules:
    - host: example.com
      http:
        paths:
          - path: /api
            pathType: Prefix
            backend:
              service:
                name: api
                port:
                  number: 80
~~~

> [!NOTE]
> An Ingress does nothing by itself. An **ingress controller**, such as ingress-nginx, must be installed in the cluster to act on it.

## Check your work

- [ ] \`kubectl get endpoints api\` lists the IPs of your ready Pods
- [ ] A Pod that fails its readiness probe disappears from that list
- [ ] Requests to \`/api\` reach the Service through the Ingress`,
  },
  {
    order: 6,
    title: "Resource limits and autoscaling",
    section: "Production readiness",
    description: "Tell the scheduler what your Pods need, understand what happens at the limit, and scale on load.",
    notesMarkdown: `A cluster can only schedule your Pods well if it knows how much they need. Without that, one busy Pod can starve its neighbours, or a node can be packed so tightly that nothing is safe.

## Requests and limits

- A **request** is what the scheduler reserves for the container. It decides *where* the Pod can run.
- A **limit** is the most the container may use. It decides *what happens* when it asks for more.

~~~yaml title="resources"
resources:
  requests:
    cpu: 250m
    memory: 256Mi
  limits:
    memory: 512Mi
~~~

\`250m\` means a quarter of a CPU core. The two resources behave differently when the limit is reached:

| Resource | When the limit is reached |
| :--- | :--- |
| **CPU** | The container is slowed down (throttled) but keeps running |
| **Memory** | The container is killed (\`OOMKilled\`) and restarted |

> [!TIP]
> Setting a memory limit but no CPU limit is a common choice. CPU throttling hurts latency even when the node has spare capacity.

## Autoscaling on load

A **HorizontalPodAutoscaler** adds Pods when load rises and removes them when it falls.

~~~yaml title="hpa.yaml"
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: api
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: api
  minReplicas: 3
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
~~~

> [!IMPORTANT]
> Utilization is measured against the CPU **request**. A Deployment with no CPU request cannot be autoscaled on CPU.

## Before you go to production

- [ ] Every container has CPU and memory requests
- [ ] Every container has a memory limit
- [ ] Readiness probes are in place (lesson 4)
- [ ] At least 3 replicas, so one node failing does not take you down`,
  },
];
