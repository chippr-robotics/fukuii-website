# fukuii Website

This repository contains the official website for the [fukuii](https://github.com/chippr-robotics/fukuii) project.

## About fukuii

fukuii is an EVM execution layer client in Scala 3, an independent continuation of IOHK's Mantis client. It runs Ethereum Classic and Mordor natively on proof of work, with an in-node stratum server for miners, and Ethereum mainnet, Sepolia, Hoodi, Ephemery and Platåberget under a consensus client over the Engine API. Full documentation: <https://docs.fukuii.com/>.

## Repository Structure

This is a monorepo containing:

- **`apps/frontend/`** - The website: static HTML pages built with Vite
- **`terraform/`** - Infrastructure as Code for GCP deployment
- **`.github/workflows/`** - CI/CD pipeline configuration
- **Root files** - `Dockerfile` and `nginx.conf` for the site's container image

## Tech Stack

### Frontend Application
- **Static HTML, CSS and plain JavaScript**: no framework
- **Vite 7 (Rolldown)**: Dev server and production build
- **Node's test runner**: Unit tests (`node --test`)
- **ESLint 9**: Linting

### Infrastructure
- **Docker**: Multi-stage containerization
- **GitHub Actions**: CI/CD pipeline
- **GCP Cloud Run**: Serverless container platform
- **Terraform**: Infrastructure as Code
- **GitHub Container Registry**: Docker image hosting

## Quick Start

### Frontend Development

```bash
cd apps/frontend
npm install
npm run dev
```

Visit `http://localhost:5173`

### Build and Test

```bash
# Run tests
npm test

# Build for production
npm run build

# Preview production build
npm run preview
```

### Docker

Build and run locally:

```bash
# Build image
docker build -t fukuii-website .

# Run container
docker run -p 8080:8080 fukuii-website
```

Visit `http://localhost:8080`

## Deployment

### CI/CD Pipeline

GitHub Actions automatically:
1. **On every push/PR**: Runs linter, tests, and builds
2. **On push to `main`**: Builds and pushes Docker image to GHCR

### Infrastructure Setup

1. **Prerequisites**:
   - GCP account with project
   - Terraform >= 1.0
   - gcloud CLI configured

2. **Configure Terraform**:
   ```bash
   cd terraform
   cp terraform.tfvars.example terraform.tfvars
   # Edit terraform.tfvars with your GCP project ID
   ```

3. **Deploy**:
   ```bash
   terraform init
   terraform plan
   terraform apply
   ```

4. **Get service URL**:
   ```bash
   terraform output service_url
   ```

See [terraform/README.md](terraform/README.md) for detailed deployment instructions.

## Project Documentation

- **[Frontend README](apps/frontend/README.md)** - Frontend development guide
- **[Terraform README](terraform/README.md)** - Infrastructure and deployment guide
- **[Main fukuii Repository](https://github.com/chippr-robotics/fukuii)** - Core blockchain client

## Website Content

The website includes the following sections:

- **Home/Overview**: Introduction to fukuii and its capabilities
- **Features**: Detailed information about key features
- **Download**: The latest stable release per platform and a table of recent stable releases, pre-releases and nightly builds, read from the fukuii repository's GitHub releases in the visitor's browser (`apps/frontend/public/downloads.js`, `release-data.js`)
- **Post-quantum** (`/post-quantum/`, `apps/frontend/post-quantum/index.html`): frame transactions (EIP-8141), leanSPHINCS and ML-DSA explained, with the status of each in the client. A second page: each page is an entry in `apps/frontend/vite.config.js`
- **Report an issue** (`/report/`, `apps/frontend/report/index.html`): a form that files issues in the fukuii repository for visitors without a GitHub account, through a small API in `apps/frontend/server/`
- **Documentation**: Getting started guides and usage examples

## Contributing

Found an issue with the website? Want to improve the content?

1. Fork this repository
2. Create a feature branch
3. Make your changes
4. Submit a pull request

## License

This website is part of the fukuii project, which is licensed under the Apache License 2.0.

## Links

- **Main Repository**: https://github.com/chippr-robotics/fukuii
- **Chippr Robotics**: https://github.com/chippr-robotics
- **Website**: https://chipprbots.com

---

Maintained by [Chippr Robotics](https://github.com/chippr-robotics) • Happy Helpful Robots 🤖
