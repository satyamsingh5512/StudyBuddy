import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from '@/lib/router';
import { ArrowLeft, Send, MoreVertical } from 'lucide-react';
import { useAtom } from 'jotai';
import { userAtom } from '@/store/atoms';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { QueryErrorState } from '@/components/QueryErrorState';
import { Input } from '@/components/ui/input';
import { useConversations, useFriends, useSendMessage, useMessagesWithUser } from '@/lib/queries';

interface Message {
  id: string;
  senderId: string;
  receiverId: string;
  message: string;
  read: boolean;
  createdAt: string;
}

interface Conversation {
  user: {
    id: string;
    username: string;
    name: string;
    avatar: string;
    avatarType: string;
    lastActive: string;
  };
  lastMessage: Message | null;
  unreadCount: number;
}

interface Friend {
  id: string;
  username: string;
  name: string;
  avatar: string;
  avatarType: string;
  lastActive: string;
}

export default function Messages() {
  const { userId } = useParams() as { userId?: string };
  const navigate = useNavigate();
  const [user] = useAtom(userAtom);
  const [selectedUser, setSelectedUser] = useState<Friend | null>(null);
  const [newMessage, setNewMessage] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const conversationsQuery = useConversations();
  const { data: conversationsData = [], isError: conversationsError, refetch: refetchConversations } = conversationsQuery;
  const { data: friendsData = [] } = useFriends();
  const {
    data: messagesData = [],
    isLoading,
    isError: messagesError,
    refetch: refetchMessages,
    isRefetching: messagesRefetching,
  } = useMessagesWithUser(userId);
  const sendMessageMutation = useSendMessage();

  const conversations = conversationsData as Conversation[];

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messagesData, scrollToBottom]);

  const sendMessage = async () => {
    if (!newMessage.trim() || !userId) return;

    try {
      await sendMessageMutation.mutateAsync({ receiverId: userId, message: newMessage.trim() });
      setNewMessage('');
    } catch (error) {
      console.error('Error sending message:', error);
    }
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));

    if (days === 0) {
      return date.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
    }
    if (days === 1) {
      return 'Yesterday';
    }
    if (days < 7) {
      return date.toLocaleDateString('en-US', { weekday: 'short' });
    }
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  useEffect(() => {
    if (!userId) {
      setSelectedUser(null);
      return;
    }

    const friend = (friendsData as Friend[]).find((candidate) => candidate.id === userId) ?? null;
    setSelectedUser(friend);
  }, [friendsData, userId]);

  if (!userId) {
    return (
      <div className="space-y-4 pb-6">
        <h1 className="text-2xl md:text-3xl font-bold">Messages</h1>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Conversations</CardTitle>
          </CardHeader>
          <CardContent>
            {conversationsError ? (
              <QueryErrorState title="Could not load conversations" onRetry={refetchConversations} />
            ) : conversations.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-muted-foreground mb-4">No conversations yet</p>
                <Button onClick={() => navigate('/friends')}>Find Friends</Button>
              </div>
            ) : (
              <div className="space-y-2">
                {conversations.map((conv) => (
                  <div
                    key={conv.user.id}
                  role="button"
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        navigate(`/messages/${conv.user.id}`);
                      }
                    }}
                    aria-label={`Open conversation with @${conv.user.username}`}
                    onClick={() => navigate(`/messages/${conv.user.id}`)}
                    className="flex items-center gap-3 rounded-lg border p-3 cursor-pointer transition-all duration-200 hover:border-primary/50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  >
                    <div className="relative">
                      <img
                        src={conv.user.avatar || 'https://via.placeholder.com/40'}
                        alt={conv.user.username}
                        className="h-10 w-10 rounded-full ring-2 ring-border"
                      />
                      {conv.unreadCount > 0 && (
                        <span className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-primary text-primary-foreground text-xs flex items-center justify-center">
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <p className="font-medium truncate">@{conv.user.username}</p>
                        {conv.lastMessage && (
                          <span className="text-xs text-muted-foreground">
                            {formatTime(conv.lastMessage.createdAt)}
                          </span>
                        )}
                      </div>
                      {conv.lastMessage && (
                        <p className="text-sm text-muted-foreground truncate">
                          {conv.lastMessage.senderId === user?.id ? 'You: ' : ''}
                          {conv.lastMessage.message}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate('/messages')}
          aria-label="Back to conversations"
          className="h-11 w-11 p-0"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        {selectedUser && (
          <>
            <img
              src={selectedUser.avatar || 'https://via.placeholder.com/32'}
              alt={selectedUser.username}
              className="h-8 w-8 rounded-full ring-2 ring-border"
            />
            <div className="flex-1">
              <p className="font-medium">@{selectedUser.username}</p>
              <p className="text-xs text-muted-foreground">{selectedUser.name}</p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              aria-label="More conversation actions"
              className="h-11 w-11 p-0"
            >
              <MoreVertical className="h-4 w-4" />
            </Button>
          </>
        )}
      </div>

      {/* Messages */}
      <Card className="flex h-[calc(100dvh-18rem)] min-h-[18rem] flex-col sm:h-[calc(100dvh-17.5rem)]">
        <CardContent className="flex-1 overflow-y-auto p-4 space-y-3">
          {isLoading ? (
            <div className="flex items-center justify-center h-full">
              <p className="text-muted-foreground">Loading messages...</p>
            </div>
          ) : messagesError ? (
            <QueryErrorState
              title="Could not load messages"
              onRetry={refetchMessages}
              retrying={messagesRefetching}
            />
          ) : messagesData.length === 0 ? (
            <div className="flex items-center justify-center h-full">
              <p className="text-muted-foreground">No messages yet. Write the first one below.</p>
            </div>
          ) : (
            <>
              {messagesData.map((message: Message, index) => {
                const isOwn = message.senderId === user?.id;
                const showDate =
                  index === 0 ||
                  new Date(messagesData[index - 1].createdAt).toDateString() !==
                    new Date(message.createdAt).toDateString();

                return (
                  <div key={message.id}>
                    {showDate && (
                      <div className="flex items-center justify-center my-4">
                        <span className="text-xs text-muted-foreground bg-muted px-3 py-1 rounded-full">
                          {new Date(message.createdAt).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                      </div>
                    )}
                    <div className={`flex ${isOwn ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[70%] rounded-lg px-4 py-2 ${
                          isOwn ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'
                        }`}
                      >
                        <p className="text-sm break-words">{message.message}</p>
                        <p
                          className={`text-xs mt-1 ${
                            isOwn ? 'text-primary-foreground/70' : 'text-muted-foreground'
                          }`}
                        >
                          {formatTime(message.createdAt)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </>
          )}
        </CardContent>

        {/* Input */}
        <div className="border-t p-4">
          <div className="flex gap-2">
            <Input
              placeholder="Type a message..."
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && sendMessage()}
              className="flex-1"
            />
            <Button onClick={sendMessage} disabled={!newMessage.trim()} aria-label="Send message">
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
