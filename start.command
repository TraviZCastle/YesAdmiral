#!/bin/bash
cd "$(dirname "$0")"
PORT=8765
echo "正在启动《百万雄兵》本地服务器: http://localhost:$PORT"
(sleep 1 && open "http://localhost:$PORT") &
/usr/bin/ruby -run -e httpd . -p $PORT
