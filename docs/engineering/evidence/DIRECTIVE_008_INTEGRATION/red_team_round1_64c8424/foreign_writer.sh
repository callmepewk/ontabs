#!/bin/bash
# simulates a concurrent, non-test-created (foreign) process using the same tmp prefix while vitest runs
sleep 20; mkdir -p /tmp/ontabs-test-FOREIGN-concurrent-run && echo "foreign data" > /tmp/ontabs-test-FOREIGN-concurrent-run/store.json
