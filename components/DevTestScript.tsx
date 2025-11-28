'use client';

import { useEffect } from 'react';
import Script from 'next/script';

export default function DevTestScript() {
  // 개발 모드에서만 테스트 스크립트 로드
  if (process.env.NODE_ENV !== 'development') {
    return null;
  }

  return (
    <Script
      src="/test-chat.js"
      strategy="afterInteractive"
      onLoad={() => {
        console.log('🧪 채팅 테스트 헬퍼 함수가 로드되었습니다!');
      }}
    />
  );
}

