#!/bin/bash
cd "$(dirname "$0")"
PORT=8765
echo "正在启动《百万雄兵》本地服务器（含云账号模拟接口）: http://localhost:$PORT"
(sleep 1 && open "http://localhost:$PORT") &
/usr/bin/ruby dev-server.rb
