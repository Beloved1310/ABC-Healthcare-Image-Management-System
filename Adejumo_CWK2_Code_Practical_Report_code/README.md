# ABC Healthcare Image Management System (IMS)

**Service-Oriented Architecture (SOA) Implementation**

A production-ready medical image management platform built with 8 independent microservices, following Service-Oriented Architecture principles.

---

## Table of Contents

- [Prerequisites](#prerequisites)
- [Quick Start (Docker Compose)](#quick-start-docker-compose)
- [Installation](#installation)
- [Configuration](#configuration)
- [Running the Application](#running-the-application)
- [Service Ports](#service-ports)
- [Accessing the Application](#accessing-the-application)
- [Development Mode](#development-mode)
- [Troubleshooting](#troubleshooting)

---

## Prerequisites

### Required

- **Docker Desktop** (v20.10+) - [Download](https://www.docker.com/products/docker-desktop)
- **Docker Compose** (v2.0+) - Included with Docker Desktop
- **Git** - For cloning the repository

### Optional (For Development)

- **Node.js** (v18+) - [Download](https://nodejs.org/)
- **MongoDB** (v7.0+) - If running services locally

---

## Quick Start (Docker Compose)

**Recommended method for running the entire application:**

```bash
# 1. git clone unzip code files
git clone <repository url>  or Unzip Code files
# OR
# Unzip code files
cd "Image Management SOA Application"

# 2. Install dependencies (first time only)
cd shared && npm install && cd ..
cd gateway && npm install && cd ..
cd services/auth-service && npm install && cd ../..
cd services/patient-service && npm install && cd ../..
cd services/image-service && npm install && cd ../..
cd services/diagnostic-service && npm install && cd ../..
cd services/financial-service && npm install && cd ../..
cd services/workflow-service && npm install && cd ../..
cd services/query-service && npm install && cd ../..
cd services/audit-service && npm install && cd ../..

# 3. Start all services
docker-compose -f docker-compose.soa.yml up -d --build

# 4. Wait 30-60 seconds for services to start, then check status
docker-compose -f docker-compose.soa.yml ps

# 5. Start the frontend (in a new terminal)
cd client
npm install  # First time only
npm start
```

**Frontend will open at:** http://localhost:3000

**Note:** Make scripts executable (Linux/Mac):
```bash
chmod +x start-mongodb-only.sh stop-mongodb.sh run-service.sh
```

---

## Installation

### Install All Dependencies

From the root directory, run:

```bash
# Install shared library
cd shared && npm install && cd ..

# Install gateway
cd gateway && npm install && cd ..

# Install all service dependencies
for dir in services/*/; do
  echo "Installing dependencies in $dir"
  cd "$dir" && npm install && cd ../..
done

# Install client dependencies
cd client && npm install && cd ..
```

Or use the automated script:

```bash
# Install all dependencies at once
for dir in shared gateway services/*/ client; do
  if [ -d "$dir" ] && [ -f "$dir/package.json" ]; then
    echo "Installing dependencies in $dir"
    cd "$dir" && npm install && cd ../..
  fi
done
```

---

## Configuration

### Environment Variables

**Important:** For production, change all default secrets and keys.

#### Option 1: Docker Compose (Recommended)

Create a `.env` file in the root directory (optional - defaults are provided):

```env
# JWT Configuration
JWT_SECRET=your_super_secret_jwt_key_change_in_production
JWT_EXPIRE=7d

# Encryption Key (must be exactly 32 characters)
ENCRYPTION_KEY=your_32_character_encryption_key_here

# Client URL
CLIENT_URL=http://localhost:3000
```

#### Option 2: Individual Service Configuration (Development)

If running services locally (not in Docker), create `.env` files in each service directory:

**services/auth-service/.env:**
```env
PORT=5001
MONGODB_URI=mongodb://localhost:27018/ims_auth
JWT_SECRET=your_super_secret_jwt_key_change_in_production
JWT_EXPIRE=7d
ENCRYPTION_KEY=your_32_character_encryption_key_here
NODE_ENV=development
CLIENT_URL=http://localhost:3000
```

**services/patient-service/.env:**
```env
PORT=5002
MONGODB_URI=mongodb://localhost:27019/ims_patient
AUTH_SERVICE_URL=http://localhost:5001
IMAGE_SERVICE_URL=http://localhost:5003
DIAGNOSTIC_SERVICE_URL=http://localhost:5004
FINANCIAL_SERVICE_URL=http://localhost:5005
CLIENT_URL=http://localhost:3000
```

**services/image-service/.env:**
```env
PORT=5003
MONGODB_URI=mongodb://localhost:27020/ims_image
AUTH_SERVICE_URL=http://localhost:5001
PATIENT_SERVICE_URL=http://localhost:5002
FINANCIAL_SERVICE_URL=http://localhost:5005
AUDIT_SERVICE_URL=http://localhost:5008
CLIENT_URL=http://localhost:3000
```

**services/diagnostic-service/.env:**
```env
PORT=5004
MONGODB_URI=mongodb://localhost:27021/ims_diagnostic
AUTH_SERVICE_URL=http://localhost:5001
IMAGE_SERVICE_URL=http://localhost:5003
FINANCIAL_SERVICE_URL=http://localhost:5005
AUDIT_SERVICE_URL=http://localhost:5008
CLIENT_URL=http://localhost:3000
```

**services/financial-service/.env:**
```env
PORT=5005
MONGODB_URI=mongodb://localhost:27022/ims_financial
AUTH_SERVICE_URL=http://localhost:5001
PATIENT_SERVICE_URL=http://localhost:5002
CLIENT_URL=http://localhost:3000
```

**services/workflow-service/.env:**
```env
PORT=5006
AUTH_SERVICE_URL=http://localhost:5001
PATIENT_SERVICE_URL=http://localhost:5002
IMAGE_SERVICE_URL=http://localhost:5003
DIAGNOSTIC_SERVICE_URL=http://localhost:5004
CLIENT_URL=http://localhost:3000
```

**services/query-service/.env:**
```env
PORT=5007
AUTH_SERVICE_URL=http://localhost:5001
PATIENT_SERVICE_URL=http://localhost:5002
IMAGE_SERVICE_URL=http://localhost:5003
DIAGNOSTIC_SERVICE_URL=http://localhost:5004
FINANCIAL_SERVICE_URL=http://localhost:5005
CLIENT_URL=http://localhost:3000
```

**services/audit-service/.env:**
```env
PORT=5008
MONGODB_URI=mongodb://localhost:27023/ims_audit
AUTH_SERVICE_URL=http://localhost:5001
CLIENT_URL=http://localhost:3000
```

**gateway/.env:**
```env
PORT=4000
CLIENT_URL=http://localhost:3000
```

---

## Running the Application

### Method 1: Docker Compose (Recommended)

**Start all services:**
```bash
docker-compose -f docker-compose.soa.yml up -d --build
```

**View logs:**
```bash
# All services
docker-compose -f docker-compose.soa.yml logs -f

# Specific service
docker-compose -f docker-compose.soa.yml logs -f auth-service
docker-compose -f docker-compose.soa.yml logs -f gateway
```

**Stop services:**
```bash
# Stop all services (keeps data)
docker-compose -f docker-compose.soa.yml down

# Stop and remove all data
docker-compose -f docker-compose.soa.yml down -v
```

**Check status:**
```bash
docker-compose -f docker-compose.soa.yml ps
```

### Method 2: Development Mode (Local)

**Step 1: Start MongoDB (Using Helper Script)**

Use the provided script to start MongoDB containers:

```bash
# Start MongoDB containers only
./start-mongodb-only.sh
```

This script will:
- Start all 6 MongoDB containers (auth, patient, image, diagnostic, financial, audit)
- Display connection URLs
- Show container status

**To stop MongoDB:**
```bash
./stop-mongodb.sh
```

**Alternative (Manual):**
```bash
docker-compose -f docker-compose.soa.yml up -d mongodb-auth mongodb-patient mongodb-image mongodb-diagnostic mongodb-financial mongodb-audit
```

**Step 2: Start Services (Terminal)**

Open separate terminals for each service. Use the helper script:

```bash
# Using helper script (recommended)
./run-service.sh auth-service
./run-service.sh patient-service
./run-service.sh image-service
./run-service.sh diagnostic-service
./run-service.sh financial-service
./run-service.sh workflow-service
./run-service.sh query-service
./run-service.sh audit-service
```

**Manual method (if preferred):**

```bash
# Terminal 1 - Auth Service
cd services/auth-service && npm start

# Terminal 2 - Patient Service
cd services/patient-service && npm start

# Terminal 3 - Image Service
cd services/image-service && npm start

# Terminal 4 - Diagnostic Service
cd services/diagnostic-service && npm start

# Terminal 5 - Financial Service
cd services/financial-service && npm start

# Terminal 6 - Workflow Service
cd services/workflow-service && npm start

# Terminal 7 - Query Service
cd services/query-service && npm start

# Terminal 8 - Audit Service
cd services/audit-service && npm start

# Terminal 9 - Gateway
cd gateway && npm start

# Terminal 10 - Client
cd client && npm start
```

**Available Helper Scripts:**
- `./start-mongodb-only.sh` - Start MongoDB containers only
- `./stop-mongodb.sh` - Stop MongoDB containers
- `./run-service.sh <service-name>` - Run a service from terminal

---

## Service Ports

### Services

| Service | Port | Health Check |
|---------|------|--------------|
| **API Gateway** | 4000 | http://localhost:4000/health |
| **Auth Service** | 5001 | http://localhost:5001/health |
| **Patient Service** | 5002 | http://localhost:5002/health |
| **Image Service** | 5003 | http://localhost:5003/health |
| **Diagnostic Service** | 5004 | http://localhost:5004/health |
| **Financial Service** | 5005 | http://localhost:5005/health |
| **Workflow Service** | 5006 | http://localhost:5006/health |
| **Query Service** | 5007 | http://localhost:5007/health |
| **Audit Service** | 5008 | http://localhost:5008/health |

### Databases

| Database | Port | Connection String |
|----------|------|-------------------|
| **Auth DB** | 27018 | mongodb://localhost:27018/ims_auth |
| **Patient DB** | 27019 | mongodb://localhost:27019/ims_patient |
| **Image DB** | 27020 | mongodb://localhost:27020/ims_image |
| **Diagnostic DB** | 27021 | mongodb://localhost:27021/ims_diagnostic |
| **Financial DB** | 27022 | mongodb://localhost:27022/ims_financial |
| **Audit DB** | 27023 | mongodb://localhost:27023/ims_audit |

---

## Accessing the Application

### Web Application

- **Frontend:** http://localhost:3000
- **API Gateway:** http://localhost:4000
- **Health Check:** http://localhost:4000/health
- **Service Discovery:** http://localhost:4000/api/services

### API Endpoints

All API requests should go through the API Gateway at `http://localhost:4000/api`

**Examples:**
- `POST http://localhost:4000/api/auth/register` - User registration
- `POST http://localhost:4000/api/auth/login` - User login
- `GET http://localhost:4000/api/patients` - List patients
- `POST http://localhost:4000/api/images/upload` - Upload image
- `GET http://localhost:4000/api/diagnostics` - List diagnostics
- `GET http://localhost:4000/api/financial` - Financial records

### Direct Service Access (Development Only)

For development/debugging, services can be accessed directly:
- Auth Service: http://localhost:5001
- Patient Service: http://localhost:5002
- Image Service: http://localhost:5003
- Diagnostic Service: http://localhost:5004
- Financial Service: http://localhost:5005
- Workflow Service: http://localhost:5006
- Query Service: http://localhost:5007
- Audit Service: http://localhost:5008

---

## Development Mode

### Prerequisites for Development

- Node.js 18+ installed
- MongoDB (via Docker or local installation)

### Running Individual Services

Use the provided script:
```bash
./run-service.sh <service-name>
```

**Available services:**
- `auth-service`
- `patient-service`
- `image-service`
- `diagnostic-service`
- `financial-service`
- `workflow-service`
- `query-service`
- `audit-service`

**Example:**
```bash
./run-service.sh auth-service
```

The script will:
- Check if the service directory exists
- Install dependencies if needed
- Load environment variables from `.env` file
- Start the service

**Prerequisites:** Make sure MongoDB is running (use `./start-mongodb-only.sh`)

### Project Structure

```
Image Management SOA Application/
├── client/              # React frontend
├── gateway/             # API Gateway
├── services/            # Microservices
│   ├── auth-service/
│   ├── patient-service/
│   ├── image-service/
│   ├── diagnostic-service/
│   ├── financial-service/
│   ├── workflow-service/
│   ├── query-service/
│   └── audit-service/
├── shared/              # Shared libraries
├── docker-compose.soa.yml  # Docker Compose configuration
├── start-mongodb-only.sh   # Helper script: Start MongoDB containers
├── stop-mongodb.sh         # Helper script: Stop MongoDB containers
├── run-service.sh          # Helper script: Run a service from terminal
└── README.md            # This file
```

### Helper Scripts

The project includes helper scripts for easier development:

**1. `start-mongodb-only.sh`**
- Starts all 6 MongoDB containers
- Useful for local development (running services from terminal)
- Usage: `./start-mongodb-only.sh`

**2. `stop-mongodb.sh`**
- Stops all MongoDB containers
- Usage: `./stop-mongodb.sh`

**3. `run-service.sh`**
- Runs a service from terminal
- Automatically installs dependencies if needed
- Loads environment variables from `.env` file
- Usage: `./run-service.sh <service-name>`
- Example: `./run-service.sh auth-service`

**Making Scripts Executable (Linux/Mac):**
```bash
chmod +x start-mongodb-only.sh stop-mongodb.sh run-service.sh
```

---

## Troubleshooting

### Port Already in Use

If a port is already in use:

```bash
# Find process using port (macOS/Linux)
lsof -i :4000  # or any port number

# Kill the process
kill -9 <PID>

# Windows
netstat -ano | findstr :4000
taskkill /PID <PID> /F
```

**Or** change the port in the service's `.env` file and `docker-compose.soa.yml`.

### Services Not Starting

**Check Docker is running:**
```bash
docker ps
```

**Check service logs:**
```bash
docker-compose -f docker-compose.soa.yml logs <service-name>
```

**Rebuild containers:**
```bash
docker-compose -f docker-compose.soa.yml up -d --build --force-recreate
```

### MongoDB Connection Issues

**Check MongoDB containers are running:**
```bash
docker-compose -f docker-compose.soa.yml ps | grep mongodb
```

**Restart MongoDB:**
```bash
docker-compose -f docker-compose.soa.yml restart mongodb-auth mongodb-patient mongodb-image mongodb-diagnostic mongodb-financial mongodb-audit
```

### Environment Variables Not Loading

- Ensure `.env` files are in the correct directories
- Check file names are exactly `.env` (not `.env.txt`)
- For Docker, ensure `.env` file is in the root directory
- Restart services after changing environment variables

### Frontend Not Connecting to Backend

- Ensure API Gateway is running on port 4000
- Check `CLIENT_URL` environment variable matches frontend URL
- Check browser console for CORS errors
- Verify all services are healthy: http://localhost:4000/health

### Dependency Installation Issues

**Clear node_modules and reinstall:**
```bash
# Remove node_modules
rm -rf node_modules package-lock.json

# Reinstall
npm install
```

**For Docker:**
```bash
docker-compose -f docker-compose.soa.yml build --no-cache
```

---

## Additional Resources

- **Technical Documentation:** `TECHNICAL_DOCUMENTATION.md`
- **Architecture Verification:** `ARCHITECTURE_VERIFICATION.md`
- **Running the Application:** `RUNNING_THE_APPLICATION.md`

---

## Security Notes

⚠️ **Important for Production:**

1. **Change all default secrets:**
   - `JWT_SECRET` - Use a strong, random secret
   - `ENCRYPTION_KEY` - Must be exactly 32 characters, use strong random key

2. **Environment Variables:**
   - Never commit `.env` files to version control
   - Use environment variable management in production (e.g., AWS Secrets Manager, Azure Key Vault)

3. **HTTPS:**
   - Use HTTPS in production (not HTTP)
   - Update `CLIENT_URL` to use HTTPS

4. **Database Security:**
   - Use strong MongoDB passwords
   - Enable MongoDB authentication
   - Restrict database access to service containers only
