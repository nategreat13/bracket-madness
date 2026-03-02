export interface PropBet {
  id: string;
  question: string;
  category: 'team' | 'player' | 'game' | 'misc';
  answerType: 'team' | 'player' | 'number' | 'boolean';
  correctAnswer: string | null;
}

export interface UserPropPick {
  propId: string;
  answer: string;
}
