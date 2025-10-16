#!/usr/bin/env bash
# Helper script to run tests with proper MongoDB Memory Server configuration

# Set MongoDB Memory Server configuration for compatibility
export MONGOMS_DOWNLOAD_URL=https://fastdl.mongodb.org/linux/mongodb-linux-x86_64-ubuntu2204-7.0.0.tgz
export MONGOMS_VERSION=7.0.0

# Run jest with all arguments passed to this script
jest "$@"
