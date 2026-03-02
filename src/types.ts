export interface User {
  id: string;
  email: string;
  name: string;
}

export interface Note {
  id: number;
  user_id: string;
  title: string;
  content: string;
  category: string;
  color: string;
  image_path?: string;
  created_at: string;
}

export type AuthMode = 'login' | 'signup';
