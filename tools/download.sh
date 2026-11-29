#!/bin/bash
# usage: download.sh https://archive.stsci.edu/missions/kepler/lightcurves/<first4>/<kepid>/ (run from a folder whose data/raw gets the files)
# list the star directory, download any missing long-cadence files
d=$1; k=$(basename $d); mkdir -p data/raw/$k
for f in $(curl -s -m 30 $d | grep -o 'kplr[0-9-]*_llc.fits' | sort -u); do [ -s data/raw/$k/$f ] || curl -s -m 60 -o data/raw/$k/$f $d$f; done
