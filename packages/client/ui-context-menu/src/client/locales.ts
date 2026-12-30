/** Context-menu operation feedback, separate from plugin display metadata. */
export const dictionaries = {
  zh: { back: '返回', close: '关闭', actions: '更多操作', failed: '操作失败，请重试' },
  en: { back: 'Back', close: 'Close', actions: 'More actions', failed: 'Could not complete the action. Try again.' },
  ja: { back: '戻る', close: '閉じる', actions: 'その他の操作', failed: '操作に失敗しました。再試行してください。' },
  es: { back: 'Atrás', close: 'Cerrar', actions: 'Más acciones', failed: 'No se pudo completar la acción. Inténtelo de nuevo.' },
  fr: { back: 'Retour', close: 'Fermer', actions: 'Plus d’actions', failed: 'Impossible de terminer l’action. Réessayez.' },
  de: { back: 'Zurück', close: 'Schließen', actions: 'Weitere Aktionen', failed: 'Die Aktion konnte nicht abgeschlossen werden. Versuchen Sie es erneut.' },
  ru: { back: 'Назад', close: 'Закрыть', actions: 'Другие действия', failed: 'Не удалось выполнить действие. Повторите попытку.' },
  pt: { back: 'Voltar', close: 'Fechar', actions: 'Mais ações', failed: 'Não foi possível concluir a ação. Tente novamente.' },
} satisfies Record<string, { back: string; close: string; actions: string; failed: string }>
