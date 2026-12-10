const button = document.querySelector('#open');
button.addEventListener('click', async () => {
  const { renderProfile } = await import('./profile.js');
  renderProfile(document.querySelector('#profile'));
  try {
    // 路线图册入口的真实观察：同一脚本路径 /profile.js，归档时带入口 desk.html
    const { observeScript } = await import('./src/api/observe-service.ts');
    await observeScript({
      scriptPath: '/profile.js',
      entrance: 'desk.html',
      kind: 'initial',
      note: '路线图册入口的真实观察',
    });
  } catch (error) {
    console.warn('实测档案观察失败', error);
  }
});
